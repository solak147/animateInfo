import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter } from "@/components/site-footer";
import { AnimeFinder } from "@/components/anime-finder";
import "./identify.css";

export const metadata: Metadata = {
  title: "截圖搜番：用動漫截圖找作品",
  description: "上傳動漫截圖或 GIF，透過 Trace.moe 找出作品名稱、集數、畫面時間點與預覽片段。",
  alternates: { canonical: "/identify" },
};

export default function IdentifyPage() {
  return (
    <main className="info-page identify-page">
      <header className="topbar">
        <Link className="brand" href="/"><span className="brand-mark">✦</span> 新番雷達</Link>
        <nav><Link href="/">首頁</Link><Link href="/movies">動畫電影</Link><Link href="/seasons">歷年新番</Link></nav>
        <Link className="nav-cta" href="/">回到首頁 <span>↗</span></Link>
      </header>
      <section className="identify-hero">
        <div className="eyebrow"><span className="pulse" /> ANIME SCENE FINDER</div>
        <h1>這是哪一部？<br /><em>讓截圖告訴你。</em></h1>
        <p>傳一張動漫截圖或 GIF，搜番小幫手會找出作品、集數和畫面出現的時間。</p>
      </section>
      <AnimeFinder />
      <SiteFooter />
    </main>
  );
}
