"use client";

import { useEffect, useRef, useState } from "react";
import type { AnimeTheme } from "@/lib/bangumi";

const query = `query FindAnimeThemes($search: String!, $first: Int!) { search(search: $search, first: $first) { anime { id title { romaji english native } year slug siteUrl animethemes(first: 100) { id slug type sequence song { title { romaji native } performances(first: 20) { artist { name { main native } } } } animethemeentries(first: 20) { videos(first: 20) { nodes { link mimetype resolution } } } } } } }`;

function normalizeTitle(value: string) {
  return value.normalize("NFKC").toLocaleLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

export function AnimeThemes({ title, alternateTitle, year }: { title: string; alternateTitle: string; year: number | null }) {
  const [themes, setThemes] = useState<AnimeTheme[]>([]);
  const [loading, setLoading] = useState(true);
  const [framePosters, setFramePosters] = useState<Record<string, string>>({});
  const [selectedVideos, setSelectedVideos] = useState<Record<string, string>>({});
  const capturedFrames = useRef(new Set<string>());
  const pendingFrames = useRef(new Set<string>());
  const posterUrls = useRef(new Set<string>());
  const captureVideos = useRef(new Set<HTMLVideoElement>());

  useEffect(() => {
    return () => {
      posterUrls.current.forEach(url => URL.revokeObjectURL(url));
      captureVideos.current.forEach(video => {
        video.pause();
        video.removeAttribute("src");
        video.load();
        video.remove();
      });
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    async function loadThemes() {
      setLoading(true);
      const titles = [...new Set([title, alternateTitle].filter(Boolean))];
      const targets = new Set(titles.map(normalizeTitle));
      try {
        for (const search of titles) {
          const response = await fetch("https://graphql.animethemes.moe/", {
            method: "POST",
            headers: { "Content-Type": "application/json", Accept: "application/json" },
            body: JSON.stringify({ query, variables: { search, first: 10 } }),
            signal: controller.signal,
          });
          if (!response.ok) continue;
          const payload = await response.json();
          const results: Record<string, any>[] = payload.data?.search?.anime || [];
          const match = results.find(item => {
            const names = [item.title?.romaji, item.title?.english, item.title?.native].filter(Boolean).map(normalizeTitle);
            const exactTitleMatch = names.some((name: string) => targets.has(name));
            const yearMatches = !year || !item.year || Math.abs(item.year - year) <= 1;
            return exactTitleMatch && yearMatches;
          });
          if (!match) continue;

          const found: AnimeTheme[] = [];
          for (const [index, theme] of (match.animethemes || []).entries()) {
            const type = String(theme.type || "").toUpperCase();
            if (type !== "OP" && type !== "ED") continue;
            const sequence = theme.sequence || theme.slug?.match(/\d+/)?.[0] || index + 1;
            const song = theme.song || {};
            const artists = (song.performances || []).map((performance: Record<string, any>) => performance.artist?.name?.main || performance.artist?.name?.native).filter(Boolean);
            const videos = (theme.animethemeentries || []).flatMap((entry: Record<string, any>) => entry.videos?.nodes || []);
            const video = videos.find((item: Record<string, any>) => typeof item.link === "string" && item.link.startsWith("https://") && item.mimetype?.startsWith("video/"));
            const videoUrls = videos
              .filter((item: Record<string, any>) => typeof item.link === "string" && item.link.startsWith("https://") && item.mimetype?.startsWith("video/"))
              .map((item: Record<string, any>) => ({ url: item.link, type: item.mimetype || "video/webm", resolution: typeof item.resolution === "number" ? item.resolution : null }));
            found.push({
              id: `${type}-${sequence}-${theme.id || index}`,
              label: `${type}${sequence}`,
              title: song.title?.romaji || song.title?.native || "未提供歌曲名稱",
              artists,
              videoUrl: video?.link || "",
              videoType: video?.mimetype || "video/webm",
              videoUrls,
              sourceUrl: match.siteUrl || `https://animethemes.moe/anime/${encodeURIComponent(match.slug || match.id)}`,
            });
          }
          if (found.length) {
            setThemes(found);
            setLoading(false);
            return;
          }
        }
        setThemes([]);
      } catch (error) {
        if (!controller.signal.aborted) setThemes([]);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void loadThemes();
    return () => controller.abort();
  }, [title, alternateTitle, year]);

  function captureFrame(video: HTMLVideoElement, themeId: string) {
    if (capturedFrames.current.has(themeId) || pendingFrames.current.has(themeId)) return;
    const source = video.currentSrc || video.src;
    if (!source) return;
    pendingFrames.current.add(themeId);

    const frameVideo = document.createElement("video");
    frameVideo.preload = "auto";
    frameVideo.muted = true;
    frameVideo.playsInline = true;
    frameVideo.tabIndex = -1;
    frameVideo.setAttribute("aria-hidden", "true");
    frameVideo.style.cssText = "position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;left:-2px;top:-2px";
    captureVideos.current.add(frameVideo);
    document.body.appendChild(frameVideo);

    const cleanup = () => {
      frameVideo.removeEventListener("loadeddata", savePreview);
      frameVideo.removeEventListener("error", cleanup);
      frameVideo.pause();
      frameVideo.removeAttribute("src");
      frameVideo.load();
      frameVideo.remove();
      captureVideos.current.delete(frameVideo);
      pendingFrames.current.delete(themeId);
    };
    const savePreview = () => {
      try {
        const canvas = document.createElement("canvas");
        const scale = Math.min(1, 960 / frameVideo.videoWidth);
        canvas.width = Math.round(frameVideo.videoWidth * scale);
        canvas.height = Math.round(frameVideo.videoHeight * scale);
        const context = canvas.getContext("2d");
        if (!context || !canvas.width || !canvas.height) {
          cleanup();
          return;
        }
        context.drawImage(frameVideo, 0, 0, canvas.width, canvas.height);
        canvas.toBlob(blob => {
          if (!blob) {
            cleanup();
            return;
          }
          const posterUrl = URL.createObjectURL(blob);
          capturedFrames.current.add(themeId);
          posterUrls.current.add(posterUrl);
          setFramePosters(current => {
            if (current[themeId]) {
              URL.revokeObjectURL(current[themeId]);
              posterUrls.current.delete(current[themeId]);
            }
            return { ...current, [themeId]: posterUrl };
          });
          cleanup();
        }, "image/jpeg", 0.82);
      } catch {
        cleanup();
      }
    };
    frameVideo.addEventListener("loadeddata", savePreview);
    frameVideo.addEventListener("error", cleanup);
    frameVideo.src = `/api/video-preview?url=${encodeURIComponent(source)}`;
    frameVideo.load();
  }

  const hasOpening = themes.some(theme => theme.label.startsWith("OP"));
  const hasEnding = themes.some(theme => theme.label.startsWith("ED"));
  const searchUrl = (kind: "OP" | "ED") => `https://www.youtube.com/results?search_query=${encodeURIComponent(`${title} anime ${kind === "OP" ? "opening" : "ending"} theme`)}`;
  return <section className="anime-themes-section">
    <div className="eyebrow dark-eyebrow"><span className="pulse"/> ANIME MUSIC</div>
    <h2>片頭曲 OP・片尾曲 ED</h2>
    <div className="anime-themes-list">
      {themes.map(theme => {
        const videos = [...(theme.videoUrls || [])].sort((a, b) => (b.resolution || 0) - (a.resolution || 0));
        const selectedVideo = videos.find(video => video.url === selectedVideos[theme.id]) || videos[0];
        return <article className="anime-theme-card" key={theme.id}>
        <span className={`anime-theme-label ${theme.label.startsWith("ED") ? "ending" : "opening"}`}>{theme.label}</span>
        <div className="anime-theme-copy">
          <h3>{theme.title}</h3>
          {theme.artists.length > 0 && <p>{theme.artists.join("、")}</p>}
        </div>
        {selectedVideo && <video
          key={`${theme.id}-${selectedVideo.url}`}
          className="anime-theme-video"
          poster={framePosters[theme.id]}
          controls
          preload="metadata"
          playsInline
          aria-label={`${theme.label}：${theme.title}`}
          onLoadedMetadata={event => captureFrame(event.currentTarget, theme.id)}
          src={selectedVideo.url}
        >
          您的瀏覽器不支援影片播放。
        </video>}
        {videos.length > 1 && <label className="anime-theme-version">播放版本
          <select value={selectedVideo?.url || ""} onChange={event => setSelectedVideos(current => ({ ...current, [theme.id]: event.target.value }))}>
            {videos.map((video, index) => <option value={video.url} key={`${theme.id}-${video.url}`}>版本 {index + 1}{video.resolution ? ` · ${video.resolution}p` : ""}</option>)}
          </select>
        </label>}
      </article>;
      })}
    </div>
    {(!hasOpening || !hasEnding) && <div className="anime-theme-searches">
      {!hasOpening && <a href={searchUrl("OP")} target="_blank" rel="noreferrer"><span>OP</span> 搜尋片頭曲影片 ↗</a>}
      {!hasEnding && <a href={searchUrl("ED")} target="_blank" rel="noreferrer"><span>ED</span> 搜尋片尾曲影片 ↗</a>}
      {!themes.length && <p>{loading ? "正在載入 OP／ED 資訊…" : "目前沒有找到可確認的曲目資料，先用 YouTube 搜尋相關影片。"}</p>}
    </div>}
    <a className="anime-themes-source" href={themes[0]?.sourceUrl || "https://animethemes.moe/"} target="_blank" rel="noreferrer">曲目資料來源：AnimeThemes ↗</a>
  </section>;
}
