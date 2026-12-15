import type { Metadata } from "next";
import Link from "next/link";
import { VoiceGame } from "@/components/voice-game";
import "./voice-game.css";

export const metadata: Metadata = {
  title: "動漫台詞模仿派對",
  description: "和朋友輪流模仿隨機日語動漫台詞，累積文字比對分數並爭奪派對冠軍。",
  alternates: { canonical: "/voice-game" },
};

export default function VoiceGamePage() {
  return (
    <main className="voice-game-page">
      <header className="topbar">
        <Link className="brand" href="/"><span className="brand-mark">✦</span> 新番雷達</Link>
        <nav><Link href="/">首頁</Link><Link href="/movies">動畫電影</Link><Link href="/seasons">歷年新番</Link></nav>
        <Link className="nav-cta" href="/">回到首頁 <span>↗</span></Link>
      </header>
      <VoiceGame />
      <footer className="voice-game-footer">
        <p>音檔與文字來自 Hugging Face 的 Japanese Anime Speech Dataset；資料集未提供每段音檔的作品名稱，且音源多來自視覺小說。</p>
        <a href="https://huggingface.co/datasets/joujiboi/japanese-anime-speech" target="_blank" rel="noreferrer">查看資料集 ↗</a>
        <small>分數比對辨識文字與音檔逐字稿的相似度，不代表發音或演技評分。語音辨識由瀏覽器提供。</small>
      </footer>
    </main>
  );
}
