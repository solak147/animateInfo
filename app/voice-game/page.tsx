import type { Metadata } from "next";
import Link from "next/link";
import { VoiceGame } from "@/components/voice-game";
import "./voice-game.css";

export const metadata: Metadata = {
  title: "動漫台詞模仿挑戰",
  description: "從 Hugging Face 隨機抽一段日語動漫語音，模仿台詞並查看文字比對分數。",
  alternates: { canonical: "/voice-game" },
};

export default function VoiceGamePage() {
  return (
    <main className="voice-game-page">
      <header className="topbar">
        <Link className="brand" href="/"><span className="brand-mark">✦</span> 新番雷達</Link>
        <nav><Link href="/">首頁</Link><Link href="/seasons">歷年新番</Link><Link href="/guide">追番指南</Link></nav>
        <Link className="nav-cta" href="/">回到首頁 <span>↗</span></Link>
      </header>
      <VoiceGame />
      <footer className="voice-game-footer">
        <p>音檔與文字來自 Hugging Face 的 Japanese Anime Speech Dataset；資料集未提供每段音檔的作品名稱，且音源多來自視覺小說。</p>
        <a href="https://huggingface.co/datasets/joujiboi/japanese-anime-speech" target="_blank" rel="noreferrer">查看資料集 ↗</a>
        <small>分數是辨識文字的相似度，不代表發音或演技評分。語音辨識由瀏覽器提供。</small>
      </footer>
    </main>
  );
}
