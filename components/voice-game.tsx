"use client";

import { useCallback, useEffect, useRef, useState } from "react";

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
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [answer, setAnswer] = useState("");
  const [score, setScore] = useState<number | null>(null);
  const [displayedScore, setDisplayedScore] = useState(0);
  const [revealRun, setRevealRun] = useState(0);
  const [showAnswer, setShowAnswer] = useState(false);
  const [listening, setListening] = useState(false);
  const [speechError, setSpeechError] = useState("");
  const [micBars, setMicBars] = useState<number[]>(Array(24).fill(0.04));
  const recognitionRef = useRef<RecognitionLike | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const meterFrameRef = useRef<number | null>(null);

  const loadChallenge = useCallback(async () => {
    setLoading(true);
    setError("");
    setAnswer("");
    setScore(null);
    setShowAnswer(false);
    setSpeechError("");
    try {
      const response = await fetch("/api/voice-game", { cache: "no-store" });
      const data = (await response.json()) as Challenge & { error?: string };
      if (!response.ok) throw new Error(data.error || "題目載入失敗，請再試一次。");
      setChallenge(data);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "題目載入失敗，請再試一次。");
    } finally {
      setLoading(false);
    }
  }, []);

  const stopMicrophone = useCallback((resetMeter = true) => {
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
    if (resetMeter) setMicBars(Array(24).fill(0.04));
  }, []);

  useEffect(() => {
    void loadChallenge();
    return () => {
      recognitionRef.current?.stop();
      stopMicrophone(false);
    };
  }, [loadChallenge, stopMicrophone]);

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
    const speechWindow = window as Window & {
      SpeechRecognition?: RecognitionConstructor;
      webkitSpeechRecognition?: RecognitionConstructor;
    };
    const SpeechRecognition = speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setSpeechError("這個瀏覽器不支援語音辨識，請直接在下方輸入你聽到的台詞。");
      return;
    }

    setSpeechError("");
    setAnswer("");
    const recognition = new SpeechRecognition();
    recognition.lang = "ja-JP";
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.onresult = (event) => {
      const transcript = Array.from({ length: event.results.length }, (_, index) => event.results[index][0].transcript).join("");
      setAnswer(transcript);
    };
    recognition.onerror = (event) => {
      setListening(false);
      stopMicrophone();
      setSpeechError(event.error === "not-allowed" ? "請允許麥克風權限後再試。" : "語音辨識沒有成功，請再試一次或直接輸入答案。");
    };
    recognition.onend = () => {
      setListening(false);
      stopMicrophone();
    };
    recognitionRef.current = recognition;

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
      const updateMeter = () => {
        analyser.getByteTimeDomainData(samples);
        const bars = Array.from({ length: 24 }, (_, barIndex) => {
          const start = Math.floor((barIndex * samples.length) / 24);
          const end = Math.floor(((barIndex + 1) * samples.length) / 24);
          let sum = 0;
          for (let index = start; index < end; index += 1) {
            const amplitude = (samples[index] - 128) / 128;
            sum += amplitude * amplitude;
          }
          return Math.min(1, Math.sqrt(sum / (end - start)) * 5);
        });
        setMicBars(bars);
        meterFrameRef.current = requestAnimationFrame(updateMeter);
      };
      meterFrameRef.current = requestAnimationFrame(updateMeter);
      recognition.start();
      setListening(true);
    } catch (startError) {
      stopMicrophone();
      setListening(false);
      setSpeechError(startError instanceof DOMException && startError.name === "NotAllowedError"
        ? "請允許麥克風權限後再試。"
        : "無法啟動麥克風或語音辨識，請確認權限後再試，也可以直接輸入答案。");
    }
  };

  const submitAnswer = () => {
    if (!challenge || !answer.trim()) return;
    setDisplayedScore(0);
    setScore(getSimilarity(answer, challenge.transcription));
    setRevealRun((current) => current + 1);
  };

  return (
    <section className="voice-game">
      <div className="voice-game-intro">
        <div className="voice-game-kicker"><span>✦</span> ANIME VOICE CHALLENGE</div>
        <h1>聽一句，<em>模仿看看。</em></h1>
        <p>抽一段日語動漫語音，聽完後用你的聲音重現台詞，看看文字辨識有多接近。</p>
      </div>

      <div className="voice-game-card">
        <div className="voice-game-card-head">
          <div className="voice-game-round"><span>🎧</span><div><small>隨機挑戰</small><strong>{challenge ? `第 ${challenge.rowIndex + 1} 題` : "準備題目中"}</strong></div></div>
          <button className="voice-game-new" type="button" onClick={() => void loadChallenge()} disabled={loading}>
            {loading ? "載入中…" : "換一題　↻"}
          </button>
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
                {challenge ? <audio controls preload="none" src={challenge.audioUrl}>你的瀏覽器不支援音訊播放。</audio> : <div className="voice-game-audio-placeholder">正在準備音檔…</div>}
                <a href={challenge?.datasetUrl} target="_blank" rel="noreferrer">音檔來源：Hugging Face ↗</a>
                <small className="voice-game-source-note">作品名稱未提供；資料集音源多來自視覺小說。</small>
              </div>
            </div>

            <div className="voice-game-instructions">
              <span>01</span> 先聽音檔，再按下方按鈕模仿。也可以直接輸入日文答案。
            </div>

            <div className="voice-game-answer">
              <label htmlFor="voice-answer">你的台詞</label>
              <textarea
                id="voice-answer"
                value={answer}
                onChange={(event) => setAnswer(event.target.value)}
                placeholder="語音辨識結果會出現在這裡，也可以手動輸入…"
                rows={2}
                disabled={loading || !challenge}
              />
              {speechError && <p className="voice-game-speech-error" role="status">{speechError}</p>}
              <div className="voice-game-actions">
                <button className={`voice-game-mic${listening ? " is-listening" : ""}`} type="button" onClick={listening ? () => recognitionRef.current?.stop() : startListening} disabled={loading || !challenge}>
                  <span>{listening ? "■" : "🎙"}</span>{listening ? "停止辨識" : "開始模仿"}
                </button>
                <button className="voice-game-submit" type="button" onClick={submitAnswer} disabled={!answer.trim() || loading || !challenge}><span>✦</span> 查看分數 <span>→</span></button>
              </div>
              {listening && (
                <div className="voice-game-meter" role="status" aria-label="麥克風音量">
                  <span>MIC LIVE</span>
                  <div className="voice-game-meter-bars" aria-hidden="true">
                    {micBars.map((level, index) => <i key={index} style={{ height: `${Math.max(3, Math.round(level * 38))}px` }} />)}
                  </div>
                  <span>正在接收聲音</span>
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
                </div>
              </div>
            )}
          </>
        )}
      </div>
      <p className="voice-game-note">本站不收集錄音；語音辨識依瀏覽器提供的服務處理。分數比較辨識出的文字，不評斷發音或演技。</p>
    </section>
  );
}
