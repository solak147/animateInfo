"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { VoiceGameEngine, type VoiceGameEngineHandle } from "@/components/voice-game-engine";

type Challenge = {
  audioUrl: string;
  transcription: string;
  rowIndex: number;
  datasetUrl: string;
};

type Player = {
  name: string;
  score: number;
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

function getSimilarity(answer: string, expected: string) {
  const clean = (value: string) => Array.from(value.normalize("NFKC").toLowerCase().replace(/[\s。、！？!?.,，．「」『』（）()]/g, ""));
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

export function VoiceGame() {
  const [phase, setPhase] = useState<"setup" | "playing" | "finished">("setup");
  const [playerNames, setPlayerNames] = useState(["玩家 1", "玩家 2"]);
  const [players, setPlayers] = useState<Player[]>([]);
  const [roundsPerPlayer, setRoundsPerPlayer] = useState(1);
  const [turnIndex, setTurnIndex] = useState(0);
  const [engineReady, setEngineReady] = useState(false);
  const [remainingTime, setRemainingTime] = useState<number | null>(null);
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [answer, setAnswer] = useState("");
  const [score, setScore] = useState<number | null>(null);
  const [displayedScore, setDisplayedScore] = useState(0);
  const [revealRun, setRevealRun] = useState(0);
  const [showAnswer, setShowAnswer] = useState(false);
  const [listening, setListening] = useState(false);
  const [micCountdownActive, setMicCountdownActive] = useState(false);
  const [micProgress, setMicProgress] = useState(0);
  const [audioPlaying, setAudioPlaying] = useState(false);
  const [audioFinished, setAudioFinished] = useState(false);
  const [audioPlaybackError, setAudioPlaybackError] = useState("");
  const [speechError, setSpeechError] = useState("");
  const [referenceWaveform, setReferenceWaveform] = useState<number[]>(emptyWaveform);
  const [voiceWaveform, setVoiceWaveform] = useState<number[]>(emptyVoiceWaveform);
  const [waveformError, setWaveformError] = useState("");
  const recognitionRef = useRef<RecognitionLike | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const meterFrameRef = useRef<number | null>(null);
  const referenceAudioContextRef = useRef<AudioContext | null>(null);
  const referenceAnalyserRef = useRef<AnalyserNode | null>(null);
  const referenceElementRef = useRef<HTMLAudioElement | null>(null);
  const referenceFrameRef = useRef<number | null>(null);
  const referenceWaveformRef = useRef<number[]>(emptyWaveform());
  const voiceWaveformRef = useRef<number[]>(emptyVoiceWaveform());
  const engineRef = useRef<VoiceGameEngineHandle>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const answerRef = useRef("");
  const recognizedBaseRef = useRef("");
  const hasSubmittedRef = useRef(false);
  const startingListeningRef = useRef(false);
  const canContinueListeningRef = useRef(false);

  const stopReferenceWaveform = useCallback(() => {
    if (referenceFrameRef.current !== null) {
      cancelAnimationFrame(referenceFrameRef.current);
      referenceFrameRef.current = null;
    }
    if (referenceAudioContextRef.current && referenceAudioContextRef.current.state !== "closed") {
      void referenceAudioContextRef.current.close();
    }
    referenceAudioContextRef.current = null;
    referenceAnalyserRef.current = null;
    referenceElementRef.current = null;
  }, []);

  const captureReferenceWaveform = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio) return;

    try {
      if (referenceElementRef.current !== audio) {
        stopReferenceWaveform();
        const context = new AudioContext();
        const analyser = context.createAnalyser();
        analyser.fftSize = 2048;
        analyser.smoothingTimeConstant = 0.15;
        const source = context.createMediaElementSource(audio);
        source.connect(analyser);
        analyser.connect(context.destination);
        referenceAudioContextRef.current = context;
        referenceAnalyserRef.current = analyser;
        referenceElementRef.current = audio;
      }

      const context = referenceAudioContextRef.current;
      const analyser = referenceAnalyserRef.current;
      if (!context || !analyser) return;
      await context.resume();

      const samples = new Uint8Array(analyser.fftSize);
      let previousIndex = -1;
      const updateWaveform = () => {
        if (audio.paused || audio.ended) {
          referenceFrameRef.current = null;
          return;
        }

        analyser.getByteTimeDomainData(samples);
        const progress = Number.isFinite(audio.duration) && audio.duration > 0
          ? Math.min(0.999, audio.currentTime / audio.duration)
          : 0;
        const index = Math.min(WAVEFORM_BARS - 1, Math.floor(progress * WAVEFORM_BARS));
        const level = getSignalLevel(samples);
        const nextWaveform = referenceWaveformRef.current.slice();
        const firstIndex = previousIndex < 0 ? 0 : previousIndex + 1;
        let changed = false;
        for (let bin = firstIndex; bin <= index; bin += 1) {
          if (level > nextWaveform[bin]) {
            nextWaveform[bin] = level;
            changed = true;
          }
        }
        if (level > nextWaveform[index]) {
          nextWaveform[index] = level;
          changed = true;
        }
        previousIndex = index;
        if (changed) {
          referenceWaveformRef.current = nextWaveform;
          setReferenceWaveform(nextWaveform);
        }
        referenceFrameRef.current = requestAnimationFrame(updateWaveform);
      };

      if (referenceFrameRef.current === null) {
        referenceFrameRef.current = requestAnimationFrame(updateWaveform);
      }
    } catch (captureError) {
      setWaveformError(captureError instanceof Error ? captureError.message : "無法分析音檔波形。");
    }
  }, [stopReferenceWaveform]);

  const loadChallenge = useCallback(async () => {
    stopReferenceWaveform();
    referenceWaveformRef.current = emptyWaveform();
    voiceWaveformRef.current = emptyVoiceWaveform();
    setReferenceWaveform(referenceWaveformRef.current);
    setVoiceWaveform(voiceWaveformRef.current);
    setWaveformError("");
    setLoading(true);
    setError("");
    setAnswer("");
    setScore(null);
    setShowAnswer(false);
    setSpeechError("");
    setAudioPlaybackError("");
    setAudioPlaying(false);
    setAudioFinished(false);
    setMicCountdownActive(false);
    setMicProgress(0);
    setRemainingTime(null);
    setChallenge(null);
    answerRef.current = "";
    recognizedBaseRef.current = "";
    hasSubmittedRef.current = false;
    canContinueListeningRef.current = false;
    engineRef.current?.startDraw();
    try {
      const response = await fetch("/api/voice-game", { cache: "no-store" });
      const data = (await response.json()) as Challenge & { error?: string };
      if (!response.ok) throw new Error(data.error || "題目載入失敗，請再試一次。");
      setChallenge(data);
      engineRef.current?.showDrawResult(data.rowIndex);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "題目載入失敗，請再試一次。");
      engineRef.current?.showDrawError();
      setLoading(false);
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
    return () => {
      canContinueListeningRef.current = false;
      recognitionRef.current?.stop();
      stopMicrophone();
      stopReferenceWaveform();
    };
  }, [stopMicrophone, stopReferenceWaveform]);

  useEffect(() => {
    if (score === null) {
      setDisplayedScore(0);
      return;
    }

    setDisplayedScore(0);
    let startTime: number | null = null;
    let frame = 0;
    const animateScore = (time: number) => {
      if (startTime === null) startTime = time;
      const progress = Math.min(1, (time - startTime) / 1100);
      const easedProgress = 1 - (1 - progress) ** 3;
      setDisplayedScore(Math.round(score * easedProgress));
      if (progress < 1) frame = requestAnimationFrame(animateScore);
    };
    frame = requestAnimationFrame(animateScore);
    return () => cancelAnimationFrame(frame);
  }, [score]);

  const startListening = async () => {
    if (listening || startingListeningRef.current) return;
    startingListeningRef.current = true;
    const speechWindow = window as Window & {
      SpeechRecognition?: RecognitionConstructor;
      webkitSpeechRecognition?: RecognitionConstructor;
    };
    const SpeechRecognition = speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;
    setSpeechError("");
    setAnswer("");
    answerRef.current = "";

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const audioContext = new AudioContext();
      const analyser = audioContext.createAnalyser();
      analyser.fftSize = 1024;
      audioContext.createMediaStreamSource(stream).connect(analyser);
      micStreamRef.current = stream;
      audioContextRef.current = audioContext;
      await audioContext.resume();

      const samples = new Uint8Array(analyser.fftSize);
      const audioDuration = audioRef.current && Number.isFinite(audioRef.current.duration) && audioRef.current.duration > 0
        ? audioRef.current.duration
        : 5;
      const captureDuration = Math.min(30, Math.max(5, Math.ceil(audioDuration)));
      const listeningStartedAt = performance.now();
      let previousVoiceIndex = -1;
      const updateMeter = () => {
        analyser.getByteTimeDomainData(samples);
        const progress = Math.min(1, (performance.now() - listeningStartedAt) / (captureDuration * 1000));
        setMicProgress(progress);
        const voiceIndex = Math.min(WAVEFORM_BARS - 1, Math.floor(progress * WAVEFORM_BARS));
        const signalLevel = getSignalLevel(samples);
        const level = signalLevel > 0.035 ? signalLevel : 0;
        const nextWaveform = voiceWaveformRef.current.slice();
        const firstIndex = previousVoiceIndex < 0 ? voiceIndex : previousVoiceIndex + 1;
        let changed = false;
        for (let index = firstIndex; index <= voiceIndex; index += 1) {
          if (level > nextWaveform[index]) {
            nextWaveform[index] = level;
            changed = true;
          }
        }
        if (level > nextWaveform[voiceIndex]) {
          nextWaveform[voiceIndex] = level;
          changed = true;
        }
        previousVoiceIndex = voiceIndex;
        if (changed) {
          voiceWaveformRef.current = nextWaveform;
          setVoiceWaveform(nextWaveform);
        }
        if (progress >= 1) {
          submitAnswer(true, answerRef.current);
          return;
        }
        meterFrameRef.current = requestAnimationFrame(updateMeter);
      };
      voiceWaveformRef.current = emptyVoiceWaveform();
      setVoiceWaveform(voiceWaveformRef.current);
      meterFrameRef.current = requestAnimationFrame(updateMeter);
      setListening(true);
      setMicProgress(0);
      engineRef.current?.startCountdown(captureDuration);

      if (!SpeechRecognition) {
        canContinueListeningRef.current = false;
        setSpeechError("這個瀏覽器不支援語音辨識，請直接輸入台詞後查看分數。");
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
          const sessionTranscript = Array.from({ length: event.results.length }, (_, index) => event.results[index][0].transcript).join("");
          const transcript = recognizedBaseRef.current + sessionTranscript;
          answerRef.current = transcript;
          setAnswer(transcript);
        };
        recognition.onerror = (event) => {
          if (event.error === "not-allowed" || event.error === "service-not-allowed" || event.error === "audio-capture") {
            canContinueListeningRef.current = false;
          }
          setSpeechError(event.error === "not-allowed"
            ? "請允許麥克風權限後再試。"
            : "語音辨識中斷，請稍候或直接輸入答案。");
        };
        recognition.onend = () => {
          if (recognitionRef.current === recognition) recognitionRef.current = null;
          recognizedBaseRef.current = answerRef.current;
          if (hasSubmittedRef.current) {
            setListening(false);
            stopMicrophone();
            return;
          }
          if (canContinueListeningRef.current) {
            startRecognition();
          }
        };
        recognitionRef.current = recognition;
        try {
          recognition.start();
        } catch {
          recognitionRef.current = null;
          canContinueListeningRef.current = false;
          setListening(false);
          stopMicrophone();
          setSpeechError("無法重新啟動語音辨識，請直接輸入答案。");
        }
      };

      recognizedBaseRef.current = "";
      startRecognition();
    } catch (startError) {
      canContinueListeningRef.current = false;
      recognitionRef.current = null;
      stopMicrophone();
      setListening(false);
      setSpeechError(startError instanceof DOMException && startError.name === "NotAllowedError"
        ? "請允許麥克風權限後再試。"
        : "無法啟動麥克風或語音辨識，請確認權限後再試，也可以直接輸入答案。");
    } finally {
      startingListeningRef.current = false;
    }
  };

  const playChallengeAudio = () => {
    const audio = audioRef.current;
    if (!audio) return;
    setAudioPlaybackError("");
    void audio.play().catch(() => {
      setAudioPlaybackError("瀏覽器未允許自動播放，請按音檔播放鍵繼續。");
    });
  };

  const submitAnswer = (timeExpired = false, submittedAnswer = answer) => {
    if (!challenge || (!submittedAnswer.trim() && !timeExpired) || hasSubmittedRef.current || players.length === 0) return;
    hasSubmittedRef.current = true;
    canContinueListeningRef.current = false;
    const roundScore = submittedAnswer.trim() ? getSimilarity(submittedAnswer, challenge.transcription) : 0;
    const currentPlayerIndex = turnIndex % players.length;
    if (recognitionRef.current) {
      recognitionRef.current.stop();
    } else if (listening) {
      setListening(false);
      stopMicrophone();
    }
    setAnswer(submittedAnswer);
    answerRef.current = submittedAnswer;
    setDisplayedScore(0);
    setScore(roundScore);
    engineRef.current?.stopCountdown();
    engineRef.current?.showScore(roundScore);
    setPlayers((currentPlayers) => currentPlayers.map((player, index) => (
      index === currentPlayerIndex ? { ...player, score: player.score + roundScore } : player
    )));
    setRevealRun((current) => current + 1);
  };

  const startParty = () => {
    const readyPlayers = playerNames.map((name) => name.trim()).filter(Boolean);
    if (readyPlayers.length === 0) return;
    setPlayers(readyPlayers.map((name) => ({ name, score: 0 })));
    setTurnIndex(0);
    setPhase("playing");
  };

  const advanceTurn = () => {
    const totalTurns = players.length * roundsPerPlayer;
    if (turnIndex + 1 >= totalTurns) {
      setPhase("finished");
      setEngineReady(false);
      return;
    }
    setTurnIndex((current) => current + 1);
  };

  useEffect(() => {
    if (phase === "playing" && engineReady) {
      void loadChallenge();
    }
  }, [engineReady, loadChallenge, phase, turnIndex]);

  const currentPlayer = players.length > 0 ? players[turnIndex % players.length] : null;
  const currentRound = players.length > 0 ? Math.floor(turnIndex / players.length) + 1 : 1;
  const totalTurns = players.length * roundsPerPlayer;
  const micProgressPercent = Math.round(micProgress * 100);

  return (
    <section className="voice-game">
      <div className="voice-game-intro">
        <div className="voice-game-kicker"><span>✦</span> ANIME VOICE CHALLENGE</div>
        <h1>動漫台詞，<em>派對開演！</em></h1>
        <p>輪流聽題、模仿台詞，看看誰最能重現原句。</p>
      </div>

      {phase === "setup" && (
        <div className="voice-game-card voice-game-setup">
          <div className="voice-game-card-head">
            <div className="voice-game-round"><span>🎉</span><div><small>MIMIC PARTY</small><strong>建立派對</strong></div></div>
            <span className="voice-game-setup-hint">同一台裝置輪流玩</span>
          </div>
          <div className="voice-game-players-heading">
            <strong>玩家名單</strong><span>至少 1 位，最多 8 位</span>
          </div>
          <div className="voice-game-player-list">
            {playerNames.map((name, index) => (
              <div className="voice-game-player-row" key={index}>
                <span>{String(index + 1).padStart(2, "0")}</span>
                <input
                  aria-label={`玩家 ${index + 1} 名稱`}
                  maxLength={16}
                  value={name}
                  onChange={(event) => setPlayerNames((names) => names.map((currentName, nameIndex) => nameIndex === index ? event.target.value : currentName))}
                  placeholder={`玩家 ${index + 1}`}
                />
                {playerNames.length > 1 && (
                  <button type="button" aria-label={`移除玩家 ${index + 1}`} onClick={() => setPlayerNames((names) => names.filter((_, nameIndex) => nameIndex !== index))}>×</button>
                )}
              </div>
            ))}
          </div>
          <button className="voice-game-add-player" type="button" onClick={() => setPlayerNames((names) => [...names, `玩家 ${names.length + 1}`])} disabled={playerNames.length >= 8}>
            ＋ 新增玩家
          </button>
          <label className="voice-game-round-setting">
            <span><strong>每位玩家的回合</strong><small>每回合會抽一段新的台詞</small></span>
            <select value={roundsPerPlayer} onChange={(event) => setRoundsPerPlayer(Number(event.target.value))}>
              {[1, 2, 3, 5].map((rounds) => <option key={rounds} value={rounds}>{rounds} 回合</option>)}
            </select>
          </label>
          <button className="voice-game-start" type="button" onClick={startParty} disabled={playerNames.every((name) => !name.trim())}>
            開始派對 <span>→</span>
          </button>
        </div>
      )}

      {phase === "finished" && (
        <div className="voice-game-card voice-game-finished">
          <div className="voice-game-finished-icon">🏆</div>
          <span className="voice-game-label">PARTY RESULTS</span>
          <h2>派對結束！</h2>
          <p>本場最高文字相似度總分</p>
          <ol className="voice-game-leaderboard">
            {[...players].sort((a, b) => b.score - a.score).map((player, index) => (
              <li key={`${player.name}-${index}`} className={index === 0 ? "is-winner" : ""}>
                <span className="voice-game-rank">{index === 0 ? "👑" : index + 1}</span>
                <strong>{player.name}</strong><b>{player.score} 分</b>
              </li>
            ))}
          </ol>
          <button className="voice-game-start" type="button" onClick={() => setPhase("setup")}>再玩一場 <span>↻</span></button>
        </div>
      )}

      {phase === "playing" && <div className="voice-game-card">
        <VoiceGameEngine
          ref={engineRef}
          onReady={setEngineReady}
          onDrawComplete={() => {
            setLoading(false);
            playChallengeAudio();
          }}
          onMicCountdownComplete={() => {
            setMicCountdownActive(false);
            void startListening();
          }}
          onCountdownTick={setRemainingTime}
          onCountdownComplete={() => {
            setMicProgress(1);
            submitAnswer(true, answerRef.current);
          }}
        />
        {remainingTime !== null && <span className="voice-game-sr-only" role="timer" aria-label={`剩餘 ${remainingTime} 秒`} />}
        <div className="voice-game-card-head">
          <div className="voice-game-round"><span>🎧</span><div><small>第 {currentRound} / {roundsPerPlayer} 回合・{currentPlayer?.name} 的回合</small><strong>{challenge ? `第 ${challenge.rowIndex + 1} 題` : "準備題目中"}</strong></div></div>
          <button className="voice-game-new" type="button" onClick={() => void loadChallenge()} disabled={loading || score !== null || listening || !engineReady}>
            {loading ? "抽取中…" : "重新抽音檔　↻"}
          </button>
        </div>
        <div className="voice-game-turn-progress" aria-label={`第 ${turnIndex + 1} 位，共 ${totalTurns} 個回合`}>
          <div><span style={{ width: `${((turnIndex + 1) / totalTurns) * 100}%` }} /></div>
          <small>{turnIndex + 1} / {totalTurns}</small>
        </div>

        {error ? (
          <div className="voice-game-error" role="alert">
            <p>{error}</p><button type="button" onClick={() => void loadChallenge()}>重新載入</button>
          </div>
        ) : (
          <>
            <div className="voice-game-player">
              <div className="voice-game-art" aria-hidden="true"><span>声</span><i>♪</i><b>✦</b></div>
              <div className="voice-game-audio">
                <span className="voice-game-label">LISTEN & REPEAT</span>
                {challenge ? (
                  <audio
                    ref={audioRef}
                    controls
                    crossOrigin="anonymous"
                    preload="auto"
                    src={challenge.audioUrl}
                    onPlay={() => {
                      setAudioPlaybackError("");
                      setAudioPlaying(true);
                      void captureReferenceWaveform();
                    }}
                    onPause={() => setAudioPlaying(false)}
                    onEnded={() => {
                      setAudioPlaying(false);
                      setAudioFinished(true);
                      if (referenceFrameRef.current !== null) {
                        cancelAnimationFrame(referenceFrameRef.current);
                        referenceFrameRef.current = null;
                      }
                      setMicCountdownActive(true);
                      engineRef.current?.startMicCountdown(3);
                    }}
                    onError={() => setAudioPlaybackError("音檔無法播放，請重新抽取再試。")}
                  >
                    你的瀏覽器不支援音訊播放。
                  </audio>
                ) : <div className="voice-game-audio-placeholder">正在準備音檔…</div>}
                {audioPlaybackError && <p className="voice-game-speech-error" role="status">{audioPlaybackError}</p>}
                <a href={challenge?.datasetUrl} target="_blank" rel="noreferrer">音檔來源：Hugging Face ↗</a>
                <small className="voice-game-source-note">作品名稱未提供；資料集音源多來自視覺小說。</small>
              </div>
            </div>

            <div className="voice-game-instructions">
              <span>01</span> 音檔播完倒數 3 秒後自動偵測麥克風；紅色指針會自行移到終點，說話停頓不會中斷偵測。
            </div>

            <div className="voice-game-answer">
              <label htmlFor="voice-answer">你的台詞</label>
              <textarea
                id="voice-answer"
                value={answer}
                onChange={(event) => {
                  answerRef.current = event.target.value;
                  setAnswer(event.target.value);
                }}
                placeholder="音檔播完會自動辨識並計分，也可以手動輸入…"
                rows={2}
                disabled={loading || !challenge || score !== null}
              />
              {speechError && <p className="voice-game-speech-error" role="status">{speechError}</p>}
              <div className="voice-game-actions">
                <button className={`voice-game-mic${listening ? " is-listening" : ""}`} type="button" onClick={startListening} disabled={loading || !challenge || score !== null || audioPlaying || !audioFinished || listening || micCountdownActive}>
                  <span>{listening ? "●" : "🎙"}</span>{micCountdownActive ? "準備開始…" : listening ? "持續偵測中…" : "重試麥克風"}
                </button>
                {(!listening || speechError) && <button className="voice-game-submit" type="button" onClick={() => submitAnswer()} disabled={!answer.trim() || loading || !challenge || score !== null || audioPlaying}><span>✦</span> 手動結算 <span>→</span></button>}
              </div>
              {audioFinished && (listening || score !== null) && (
                <div className="voice-game-meter" role="status" aria-label="麥克風音量">
                  <div className="voice-game-meter-heading">
                    <span>{listening ? "MIC LIVE" : "VOICE CAPTURED"}</span>
                    <span>掃描進度 {micProgressPercent}%</span>
                  </div>
                  <div
                    className="voice-game-waveform"
                    role="progressbar"
                    aria-label="麥克風偵測進度"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={micProgressPercent}
                  >
                    <div className="voice-game-waveform-bars voice-game-reference-bars" aria-hidden="true">
                      {referenceWaveform.map((level, index) => <i key={index} style={{ height: `${Math.max(2, Math.round(level * 34))}px` }} />)}
                    </div>
                    <div className="voice-game-waveform-bars voice-game-voice-bars" aria-hidden="true">
                      {voiceWaveform.map((level, index) => <i key={index} style={{ height: `${Math.round(level * 34)}px` }} />)}
                    </div>
                    <span className="voice-game-waveform-cursor" style={{ left: `${micProgress * 100}%` }} />
                  </div>
                  <small>{waveformError || "藍色：音檔波形　橘色：麥克風波形　紅線：自動掃描進度"}</small>
                </div>
              )}
            </div>

            {score !== null && (
              <div className="voice-game-award" key={revealRun} aria-live="polite">
                <div className="voice-game-award-stage">
                  <div className="voice-game-award-spark spark-one">✦</div>
                  <div className="voice-game-award-spark spark-two">✧</div>
                  <div className="voice-game-award-spark spark-three">✦</div>
                  <div className="voice-game-confetti" aria-hidden="true">
                    {Array.from({ length: 16 }, (_, index) => <i key={index} />)}
                  </div>
                  <div className="voice-game-podium-scene" aria-label="原創角色站上第一名頒獎台">
                    <div className="voice-game-podium-person" aria-hidden="true">
                      <div className="voice-game-person-head"><i /><b /></div>
                      <div className="voice-game-person-body"><span>★</span></div>
                    </div>
                    <div className="voice-game-podium-block podium-second"><span>2</span></div>
                    <div className="voice-game-podium-block podium-first"><span>1</span></div>
                    <div className="voice-game-podium-block podium-third"><span>3</span></div>
                  </div>
                  <span className="voice-game-award-caption">VOICE STAR</span>
                </div>
                <div className="voice-game-award-details">
                  <span className="voice-game-label">文字比對分數</span>
                  <div className={`voice-game-score-value${displayedScore !== score ? " is-counting" : ""}`}><strong>{displayedScore}</strong><span>分</span></div>
                  <strong className="voice-game-award-message">{score >= 85 ? "太厲害了，幾乎一模一樣！" : score >= 55 ? "不錯喔，再聽一次更接近！" : "再聽一次，抓住每個音節！"}</strong>
                  <p className="voice-game-recognized">辨識結果：{answer}</p>
                  <button className="voice-game-answer-toggle" type="button" onClick={() => setShowAnswer((visible) => !visible)}>{showAnswer ? "收起正確台詞" : "看正確台詞"} <span>{showAnswer ? "−" : "+"}</span></button>
                  {showAnswer && <p className="voice-game-transcription">{challenge?.transcription}</p>}
                  <button className="voice-game-next-turn" type="button" onClick={advanceTurn}>{turnIndex + 1 >= totalTurns ? "查看最終排名" : "交給下一位"} <span>→</span></button>
                </div>
              </div>
            )}
          </>
        )}
      </div>}
      <p className="voice-game-note">本站不收集錄音；語音辨識依瀏覽器提供的服務處理。分數比對辨識文字與音檔逐字稿的相似度，不評斷發音或演技。</p>
    </section>
  );
}
