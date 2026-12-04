"use client";

import { useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from "react";

type Match = {
  anilist: number;
  filename: string;
  episode: number | string | null;
  from: number;
  to: number;
  similarity: number;
  video: string;
  image: string;
  title: { native: string; romaji: string; english: string };
};

const maxFileSize = 10 * 1024 * 1024;
const allowedTypes = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function readTitle(value: unknown): Match["title"] {
  if (!isRecord(value)) return { native: "", romaji: "", english: "" };
  return {
    native: typeof value.native === "string" ? value.native : "",
    romaji: typeof value.romaji === "string" ? value.romaji : "",
    english: typeof value.english === "string" ? value.english : "",
  };
}

function readMatches(payload: unknown): Match[] {
  if (!isRecord(payload) || !Array.isArray(payload.result)) {
    throw new Error("搜番服務回傳的結果格式不正確，請稍後再試。");
  }

  return payload.result.flatMap((item): Match[] => {
    if (!isRecord(item) || typeof item.from !== "number" || typeof item.to !== "number") return [];
    const animeInfo = isRecord(item.anilist) ? item.anilist : null;
    const anilist = typeof item.anilist === "number" ? item.anilist : animeInfo?.id;
    if (typeof anilist !== "number") return [];
    return [{
      anilist,
      filename: typeof item.filename === "string" ? item.filename : "",
      episode: typeof item.episode === "number" || typeof item.episode === "string" ? item.episode : null,
      from: item.from,
      to: item.to,
      similarity: typeof item.similarity === "number" ? item.similarity : 0,
      video: typeof item.video === "string" ? item.video : "",
      image: typeof item.image === "string" ? item.image : "",
      title: readTitle(animeInfo?.title ?? item.title),
    }];
  }).slice(0, 5);
}

function formatTime(seconds: number) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remaining = Math.floor(seconds % 60);
  return [hours, minutes, remaining].map(value => String(value).padStart(2, "0")).join(":");
}

export function AnimeFinder({ embedded = false, onMinimize }: { embedded?: boolean; onMinimize?: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [matches, setMatches] = useState<Match[] | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const messagesRef = useRef<HTMLDivElement>(null);
  const previewUrl = useMemo(() => file ? URL.createObjectURL(file) : "", [file]);

  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  useEffect(() => {
    const messages = messagesRef.current;
    if (messages) messages.scrollTop = messages.scrollHeight;
  }, [file, matches, error, loading]);

  function chooseFile(nextFile: File | undefined) {
    if (!nextFile) return;
    setError("");
    if (!allowedTypes.has(nextFile.type)) {
      setError("目前支援 JPG、PNG、WebP 與 GIF 圖片。");
      return;
    }
    if (nextFile.size === 0 || nextFile.size > maxFileSize) {
      setError("圖片大小需介於 1 byte 至 10 MB。");
      return;
    }
    setMatches(null);
    setFile(nextFile);
  }

  function onFileChange(event: ChangeEvent<HTMLInputElement>) {
    chooseFile(event.target.files?.[0]);
    event.target.value = "";
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    chooseFile(event.dataTransfer.files[0]);
  }

  async function search() {
    if (!file || loading) return;
    setLoading(true);
    setError("");
    setMatches(null);
    const body = new FormData();
    body.append("image", file);

    try {
      const response = await fetch("https://api.trace.moe/search?anilistInfo=1", { method: "POST", body });
      if (!response.ok) {
        throw new Error(response.status === 429
          ? "搜番服務目前忙碌，請稍後再試。"
          : "搜番服務暫時無法處理這張圖片，請稍後再試。");
      }
      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        throw new Error("搜番服務回傳的結果格式不正確，請稍後再試。");
      }
      setMatches(readMatches(payload));
    } catch (caught) {
      setError(caught instanceof TypeError
        ? "無法連線至 Trace.moe，請檢查網路後再試。"
        : caught instanceof Error ? caught.message : "無法完成搜尋，請稍後再試。");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className={`finder-shell${embedded ? " finder-shell-embedded" : ""}${file ? " has-pinned-preview" : ""}`} aria-label="截圖搜番機器人">
      <div className="finder-chat">
        <div className="finder-chat-head">
          <span className="finder-avatar">✦</span>
          <div><strong>搜番小幫手</strong><small><i /> 隨時準備幫你找動畫</small></div>
          {onMinimize && <button className="finder-minimize" type="button" onClick={onMinimize} aria-label="縮小搜番對話框">−</button>}
        </div>
        {file && (
          <div className="finder-pinned-preview">
            <img src={previewUrl} alt="已選取的動漫畫面" />
            <div><strong>已選取的畫面</strong><span>{file.name}</span></div>
          </div>
        )}
        <div className="finder-messages" aria-live="polite" ref={messagesRef}>
          <div className="finder-message finder-bot-message">
            嗨！目前僅支援 TV 動畫、劇場版、OVA 等動畫作品的截圖或 GIF。傳給我，我來幫你找出作品和出現片段。
          </div>
          {loading && <div className="finder-message finder-bot-message finder-loading">正在比對畫面<span>•••</span></div>}
          {error && <div className="finder-message finder-error" role="alert">{error}</div>}
          {matches && matches.length === 0 && (
            <div className="finder-message finder-bot-message">沒有找到相似片段，試試畫面更清楚、人物或背景更完整的截圖吧。</div>
          )}
          {matches?.map((match, index) => {
            const title = match.title.native || match.title.english || match.title.romaji || match.filename || "未知作品";
            return (
              <article className="finder-result" key={`${match.anilist}-${match.from}-${index}`}>
                <div className="finder-result-heading">
                  <span>{index === 0 ? "最相符結果" : `其他可能結果 ${index + 1}`}</span>
                  <strong>{Math.round(match.similarity * 100)}% 相似</strong>
                </div>
                <h2>{title}</h2>
                {(match.title.english || match.title.romaji) && (match.title.native || match.title.english) && (
                  <p className="finder-alt-title">{match.title.english || match.title.romaji}</p>
                )}
                <div className="finder-result-meta">
                  <span>集數 <strong>{match.episode ?? "未提供"}</strong></span>
                  <span>出現時間 <strong>{formatTime(match.from)}</strong></span>
                </div>
                {match.video && (
                  <video className="finder-video" src={match.video} poster={match.image || undefined} controls muted playsInline preload="none">
                    您的瀏覽器不支援影片預覽。
                  </video>
                )}
                <p className="finder-source">辨識服務：Trace.moe</p>
              </article>
            );
          })}
        </div>
        <div
          className={`finder-composer${dragging ? " is-dragging" : ""}`}
          onDragOver={event => { event.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
        >
          <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={onFileChange} hidden />
          <button className="finder-attach" type="button" onClick={() => inputRef.current?.click()} aria-label="選擇圖片">＋</button>
          <span className="finder-prompt">{dragging ? "放開以上傳圖片" : file ? "圖片已準備好，按送出開始搜尋" : "拖曳圖片到這裡，或點＋選擇"}</span>
          <button className="finder-send" type="button" onClick={search} disabled={!file || loading}>{loading ? "搜尋中…" : "送出"}</button>
        </div>
        <p className="finder-disclaimer">支援 JPG、PNG、WebP、GIF，單檔上限 10 MB。圖片會由你的瀏覽器直接傳送至 Trace.moe，不經本站伺服器。</p>
      </div>
    </section>
  );
}
