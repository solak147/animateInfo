"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  VoiceGameEngine,
  type VoiceGameEngineHandle,
  type VoiceGameView,
} from "@/components/voice-game-engine";

type Challenge = {
  audioUrl: string;
  transcription: string;
  rowIndex: number;
  datasetUrl: string;
};

type RecognitionResult = {
  0: { transcript: string };
  isFinal: boolean;
};

type RecognitionEvent = {
  resultIndex: number;
  results: ArrayLike<RecognitionResult>;
};

type RecognitionLike = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: RecognitionEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

type RecognitionConstructor = new () => RecognitionLike;

const WAVEFORM_BARS = 48;
const emptyWaveform = () => Array<number>(WAVEFORM_BARS).fill(0.03);
const emptyVoiceWaveform = () => Array<number>(WAVEFORM_BARS).fill(0);

function getSignalLevel(samples: Uint8Array) {
  let sum = 0;
  for (const sample of samples) {
    const amplitude = (sample - 128) / 128;
    sum += amplitude * amplitude;
  }
  return Math.min(1, Math.sqrt(sum / samples.length) * 5);
}

function getMicrophoneSignalLevel(samples: Uint8Array) {
  let sum = 0;
  for (const sample of samples) {
    const amplitude = (sample - 128) / 128;
    sum += amplitude * amplitude;
  }
  // Browser noise suppression and automatic gain control can make speech much
  // quieter than the reference track. Boost it before drawing the voice bars.
  return Math.min(1, Math.sqrt(sum / samples.length) * 14);
}

function getSimilarity(answer: string, expected: string) {
  const clean = (value: string) => Array.from(
    value.normalize("NFKC").toLowerCase().replace(/[\s。、！？!?.,，．「」『』（）()]/g, ""),
  );
  const left = clean(answer);
  const right = clean(expected);
  if (!left.length || !right.length) return 0;

  let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let i = 1; i <= left.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= right.length; j += 1) {
      current[j] = Math.min(
        current[j - 1] + 1,
        previous[j] + 1,
        previous[j - 1] + (left[i - 1] === right[j - 1] ? 0 : 1),
      );
    }
    previous = current;
  }
  return Math.max(0, Math.round((1 - previous[right.length] / Math.max(left.length, right.length)) * 100));
}

const initialView: VoiceGameView = {
  phase: "setup",
  playerNames: ["玩家 1", "玩家 2"],
  roundsPerPlayer: 1,
  players: [],
  turnIndex: 0,
  challenge: null,
  loading: false,
  error: "",
  answer: "",
  score: null,
  listening: false,
  micCountdownActive: false,
  micProgress: 0,
  remainingTime: null,
  audioFinished: false,
  audioPlaying: false,
  speechError: "",
  audioPlaybackError: "",
  waveformError: "",
  referenceWaveform: emptyWaveform(),
  voiceWaveform: emptyVoiceWaveform(),
  showAnswer: false,
};

export function VoiceGame() {
  const router = useRouter();
  const [view, setView] = useState<VoiceGameView>(initialView);
  const viewRef = useRef(view);
  viewRef.current = view;

  const engineRef = useRef<VoiceGameEngineHandle>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const recognitionRef = useRef<RecognitionLike | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const meterFrameRef = useRef<number | null>(null);
  const referenceAudioContextRef = useRef<AudioContext | null>(null);
  const referenceAnalyserRef = useRef<AnalyserNode | null>(null);
  const referenceSourceRef = useRef<MediaElementAudioSourceNode | null>(null);
  const referenceFrameRef = useRef<number | null>(null);
  const answerRef = useRef("");
  const hasSubmittedRef = useRef(false);
  const startingListeningRef = useRef(false);
  const canContinueListeningRef = useRef(false);
  const recognizedBaseRef = useRef("");
  const challengeAudioRef = useRef<Challenge | null>(null);

  const stopReferenceWaveform = useCallback(() => {
    if (referenceFrameRef.current !== null) {
      cancelAnimationFrame(referenceFrameRef.current);
      referenceFrameRef.current = null;
    }
  }, []);

  const captureReferenceWaveform = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio) return;
    try {
      let context = referenceAudioContextRef.current;
      let analyser = referenceAnalyserRef.current;
      if (!context || !analyser) {
        context = new AudioContext();
        analyser = context.createAnalyser();
        analyser.fftSize = 2048;
        analyser.smoothingTimeConstant = 0.15;
        referenceSourceRef.current = context.createMediaElementSource(audio);
        referenceSourceRef.current.connect(analyser);
        analyser.connect(context.destination);
        referenceAudioContextRef.current = context;
        referenceAnalyserRef.current = analyser;
      }
      await context.resume();
      stopReferenceWaveform();
      const samples = new Uint8Array(analyser.fftSize);
      const waveform = emptyWaveform();
      let lastIndex = -1;
      const update = () => {
        if (audio.paused || audio.ended) {
          referenceFrameRef.current = null;
          return;
        }
        analyser.getByteTimeDomainData(samples);
        const progress = Number.isFinite(audio.duration) && audio.duration > 0
          ? Math.min(0.999, audio.currentTime / audio.duration)
          : 0;
        const index = Math.min(WAVEFORM_BARS - 1, Math.floor(progress * WAVEFORM_BARS));
        const level = Math.max(0.03, getSignalLevel(samples));
        const firstIndex = lastIndex < 0 ? 0 : lastIndex + 1;
        for (let bin = firstIndex; bin <= index; bin += 1) {
          waveform[bin] = Math.max(waveform[bin], level);
        }
        if (level > waveform[index]) waveform[index] = level;
        if (index !== lastIndex) {
          setView((current) => ({ ...current, referenceWaveform: waveform.slice() }));
          lastIndex = index;
        }
        referenceFrameRef.current = requestAnimationFrame(update);
      };
      referenceFrameRef.current = requestAnimationFrame(update);
    } catch (captureError) {
      setView((current) => ({
        ...current,
        waveformError: captureError instanceof Error ? captureError.message : "無法分析音檔波形。",
      }));
    }
  }, [stopReferenceWaveform]);

  const stopMicrophone = useCallback(() => {
    if (meterFrameRef.current !== null) {
      cancelAnimationFrame(meterFrameRef.current);
      meterFrameRef.current = null;
    }
    micStreamRef.current?.getTracks().forEach((track) => track.stop());
    micStreamRef.current = null;
    if (audioContextRef.current && audioContextRef.current.state !== "closed") {
      void audioContextRef.current.close();
    }
    audioContextRef.current = null;
  }, []);

  useEffect(() => {
    const audio = new Audio();
    audio.preload = "auto";
    audio.crossOrigin = "anonymous";
    audioRef.current = audio;
    audio.onplay = () => {
      setView((current) => ({ ...current, audioPlaying: true, audioPlaybackError: "" }));
      void captureReferenceWaveform();
    };
    audio.onpause = () => setView((current) => ({ ...current, audioPlaying: false }));
    audio.onended = () => {
      stopReferenceWaveform();
      setView((current) => ({
        ...current,
        audioPlaying: false,
        audioFinished: true,
        micCountdownActive: true,
        remainingTime: 3,
      }));
      engineRef.current?.startMicCountdown(3);
    };
    audio.onerror = () => setView((current) => ({ ...current, audioPlaying: false, audioPlaybackError: "音檔無法播放，請重新抽取再試。" }));
    return () => {
      canContinueListeningRef.current = false;
      recognitionRef.current?.stop();
      stopMicrophone();
      stopReferenceWaveform();
      if (referenceAudioContextRef.current && referenceAudioContextRef.current.state !== "closed") {
        void referenceAudioContextRef.current.close();
      }
      audio.pause();
      audio.src = "";
    };
  }, [captureReferenceWaveform, stopMicrophone, stopReferenceWaveform]);

  const loadChallenge = useCallback(async () => {
    const current = viewRef.current;
    if (current.phase !== "playing") return;
    stopMicrophone();
    stopReferenceWaveform();
    hasSubmittedRef.current = false;
    answerRef.current = "";
    recognizedBaseRef.current = "";
    canContinueListeningRef.current = false;
    setView((previous) => ({
      ...previous,
      loading: true,
      error: "",
      answer: "",
      score: null,
      listening: false,
      micCountdownActive: false,
      micProgress: 0,
      remainingTime: null,
      audioFinished: false,
      audioPlaying: false,
      speechError: "",
      audioPlaybackError: "",
      waveformError: "",
      challenge: null,
      showAnswer: false,
      referenceWaveform: emptyWaveform(),
      voiceWaveform: emptyVoiceWaveform(),
    }));
    engineRef.current?.startDraw();
    try {
      const response = await fetch("/api/voice-game", { cache: "no-store" });
      const data = (await response.json()) as Challenge & { error?: string };
      if (!response.ok) throw new Error(data.error || "題目載入失敗，請再試一次。");
      challengeAudioRef.current = data;
      setView((previous) => ({
        ...previous,
        loading: false,
        challenge: {
          rowIndex: data.rowIndex,
          transcription: data.transcription,
          datasetUrl: data.datasetUrl,
        },
      }));
      if (audioRef.current) {
        audioRef.current.src = data.audioUrl;
        audioRef.current.load();
      }
      engineRef.current?.showDrawResult(data.rowIndex);
    } catch (loadError) {
      setView((previous) => ({
        ...previous,
        loading: false,
        error: loadError instanceof Error ? loadError.message : "題目載入失敗，請再試一次。",
      }));
      engineRef.current?.showDrawError();
    }
  }, [stopMicrophone, stopReferenceWaveform]);

  const playChallengeAudio = useCallback(() => {
    const data = challengeAudioRef.current;
    if (!data || !audioRef.current) return;
    void audioRef.current.play().catch(() => {
      setView((current) => ({
        ...current,
        audioPlaybackError: "瀏覽器未允許自動播放，請按音檔播放鍵繼續。",
      }));
    });
  }, []);

  const submitAnswer = useCallback((submittedAnswer?: string, timeExpired = false) => {
    const current = viewRef.current;
    const challenge = challengeAudioRef.current;
    if (!challenge || hasSubmittedRef.current || current.players.length === 0) return;
    const finalAnswer = (submittedAnswer ?? answerRef.current).trim();
    if (!finalAnswer && !timeExpired) return;
    hasSubmittedRef.current = true;
    canContinueListeningRef.current = false;
    recognitionRef.current?.stop();
    recognitionRef.current = null;
    stopMicrophone();

    const roundScore = getSimilarity(finalAnswer, challenge.transcription);
    const playerIndex = current.turnIndex % current.players.length;
    setView((previous) => ({
      ...previous,
      answer: finalAnswer,
      score: roundScore,
      listening: false,
      micCountdownActive: false,
      remainingTime: null,
      players: previous.players.map((player, index) =>
        index === playerIndex ? { ...player, score: player.score + roundScore } : player,
      ),
    }));
    answerRef.current = finalAnswer;
  }, [stopMicrophone]);

  const startListening = useCallback(async () => {
    if (startingListeningRef.current || viewRef.current.listening) return;
    startingListeningRef.current = true;
    const speechWindow = window as Window & {
      SpeechRecognition?: RecognitionConstructor;
      webkitSpeechRecognition?: RecognitionConstructor;
    };
    const SpeechRecognition = speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;
    setView((current) => ({
      ...current,
      speechError: "",
      answer: "",
      listening: true,
      micCountdownActive: false,
      remainingTime: null,
    }));
    answerRef.current = "";
    recognizedBaseRef.current = "";

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const context = new AudioContext();
      const analyser = context.createAnalyser();
      analyser.fftSize = 1024;
      context.createMediaStreamSource(stream).connect(analyser);
      micStreamRef.current = stream;
      audioContextRef.current = context;
      await context.resume();

      const samples = new Uint8Array(analyser.fftSize);
      const audioDuration = audioRef.current && Number.isFinite(audioRef.current.duration) && audioRef.current.duration > 0
        ? audioRef.current.duration
        : 5;
      const captureDuration = Math.min(30, Math.max(5, Math.ceil(audioDuration)));
      const startedAt = performance.now();
      let previousIndex = -1;
      const updateMeter = () => {
        analyser.getByteTimeDomainData(samples);
        const progress = Math.min(1, (performance.now() - startedAt) / (captureDuration * 1000));
        const voiceIndex = Math.min(WAVEFORM_BARS - 1, Math.floor(progress * WAVEFORM_BARS));
        const level = getMicrophoneSignalLevel(samples);
        setView((current) => {
          const voiceWaveform = current.voiceWaveform.slice();
          const firstIndex = previousIndex < 0 ? voiceIndex : previousIndex + 1;
          for (let index = firstIndex; index <= voiceIndex; index += 1) {
            voiceWaveform[index] = Math.max(voiceWaveform[index], level > 0.035 ? level : 0);
          }
          // Keep sampling the active bar until the cursor moves on. Sampling
          // only when entering a bar can miss speech that starts a moment later.
          voiceWaveform[voiceIndex] = Math.max(
            voiceWaveform[voiceIndex],
            level > 0.035 ? level : 0,
          );
          return { ...current, micProgress: progress, voiceWaveform };
        });
        previousIndex = voiceIndex;
        if (progress >= 1) {
          submitAnswer(answerRef.current, true);
          return;
        }
        meterFrameRef.current = requestAnimationFrame(updateMeter);
      };
      setView((current) => ({ ...current, voiceWaveform: emptyVoiceWaveform(), micProgress: 0 }));
      meterFrameRef.current = requestAnimationFrame(updateMeter);
      engineRef.current?.startCountdown(captureDuration);

      if (!SpeechRecognition) {
        canContinueListeningRef.current = false;
        setView((current) => ({ ...current, speechError: "這個瀏覽器不支援語音辨識，請直接輸入台詞。" }));
        return;
      }

      canContinueListeningRef.current = true;
      const startRecognition = () => {
        if (!canContinueListeningRef.current || hasSubmittedRef.current) return;
        const recognition = new SpeechRecognition();
        recognition.lang = "ja-JP";
        recognition.interimResults = true;
        recognition.continuous = true;
        recognition.onresult = (event) => {
          const sessionTranscript = Array.from(
            { length: event.results.length },
            (_, index) => event.results[index][0].transcript,
          ).join("");
          const transcript = recognizedBaseRef.current + sessionTranscript;
          answerRef.current = transcript;
          setView((current) => ({ ...current, answer: transcript }));
        };
        recognition.onerror = (event) => {
          if (event.error === "not-allowed" || event.error === "service-not-allowed" || event.error === "audio-capture") {
            canContinueListeningRef.current = false;
          }
          setView((current) => ({
            ...current,
            speechError: event.error === "not-allowed"
              ? "請允許麥克風權限後再試。"
              : "語音辨識中斷，可直接輸入答案。",
          }));
        };
        recognition.onend = () => {
          if (recognitionRef.current === recognition) recognitionRef.current = null;
          recognizedBaseRef.current = answerRef.current;
          if (!hasSubmittedRef.current && canContinueListeningRef.current) startRecognition();
        };
        recognitionRef.current = recognition;
        try {
          recognition.start();
        } catch {
          canContinueListeningRef.current = false;
          setView((current) => ({ ...current, listening: false, speechError: "無法啟動語音辨識，請直接輸入答案。" }));
        }
      };
      startRecognition();
    } catch (startError) {
      canContinueListeningRef.current = false;
      stopMicrophone();
      setView((current) => ({
        ...current,
        listening: false,
        speechError: startError instanceof DOMException && startError.name === "NotAllowedError"
          ? "請允許麥克風權限後再試。"
          : "無法啟動麥克風或語音辨識，也可以直接輸入答案。",
      }));
    } finally {
      startingListeningRef.current = false;
    }
  }, [submitAnswer, stopMicrophone]);

  const startParty = useCallback(() => {
    const current = viewRef.current;
    const names = current.playerNames.map((name) => name.trim()).filter(Boolean);
    if (!names.length) return;
    setView((previous) => ({
      ...previous,
      phase: "playing",
      players: names.map((name) => ({ name, score: 0 })),
      turnIndex: 0,
    }));
  }, []);

  const advanceTurn = useCallback(() => {
    const current = viewRef.current;
    const totalTurns = current.players.length * current.roundsPerPlayer;
    if (current.turnIndex + 1 >= totalTurns) {
      setView((previous) => ({ ...previous, phase: "finished", listening: false }));
      return;
    }
    setView((previous) => ({ ...previous, turnIndex: previous.turnIndex + 1 }));
  }, []);

  useEffect(() => {
    engineRef.current?.update(view);
  }, [view]);

  useEffect(() => {
    if (view.phase === "playing" && view.turnIndex >= 0) {
      void loadChallenge();
    }
    // 每次換回合都抽題；切換 phase 時只執行一次。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view.phase, view.turnIndex]);

  const setAnswer = (answer: string) => {
    answerRef.current = answer;
    setView((current) => ({ ...current, answer }));
  };

  return (
    <section className="voice-game">
      <button
        className="voice-game-back"
        type="button"
        onClick={() => {
          if (window.history.length > 1) router.back();
          else router.push("/");
        }}
      >
        <span aria-hidden="true">&#8592;</span> &#x8FD4;&#x56DE;&#x4E0A;&#x4E00;&#x9801;
      </button>
      <VoiceGameEngine
        ref={engineRef}
        initialState={view}
        onReady={(ready) => {
          if (ready) engineRef.current?.update(viewRef.current);
        }}
        onDrawComplete={playChallengeAudio}
        onMicCountdownComplete={() => void startListening()}
        onCountdownTick={(seconds) => setView((current) => ({ ...current, remainingTime: seconds }))}
        onCountdownComplete={() => submitAnswer(answerRef.current, true)}
        onPlayerNamesChange={(names) => setView((current) => ({ ...current, playerNames: names }))}
        onRoundsChange={(rounds) => setView((current) => ({ ...current, roundsPerPlayer: rounds }))}
        onStartParty={startParty}
        onAddPlayer={() => setView((current) => current.playerNames.length < 8
          ? { ...current, playerNames: [...current.playerNames, `玩家 ${current.playerNames.length + 1}`] }
          : current)}
        onRemovePlayer={(index) => setView((current) => ({
          ...current,
          playerNames: current.playerNames.length > 1
            ? current.playerNames.filter((_, nameIndex) => nameIndex !== index)
            : current.playerNames,
        }))}
        onLoadChallenge={() => void loadChallenge()}
        onPlayAudio={playChallengeAudio}
        onAnswerChange={setAnswer}
        onStartListening={() => void startListening()}
        onSubmit={() => submitAnswer(answerRef.current)}
        onNextTurn={advanceTurn}
        onToggleAnswer={() => setView((current) => ({ ...current, showAnswer: !current.showAnswer }))}
        onRestart={() => setView(initialView)}
      />
    </section>
  );
}
