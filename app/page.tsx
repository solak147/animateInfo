import Link from "next/link";
import { getSeasonAnime, searchAnime } from "@/lib/bangumi";
import { AnimeGrid } from "@/components/anime-grid";
import { HeaderSearch } from "@/components/header-search";
import { WeeklySchedule } from "@/components/weekly-schedule";
import { SiteFooter } from "@/components/site-footer";
import { AnimeFinderWidget } from "@/components/anime-finder-widget";
import { HomeBannerCarousel } from "@/components/home-banner-carousel";
import { MobileHomeMenu } from "@/components/mobile-home-menu";
import type { Metadata } from "next";
import "./identify/identify.css";

export const metadata: Metadata = {
  title: "本季新番動畫與播放資訊",
  description: "整理本季新番動畫、作品介紹與每週播放表，並提供歷年季度索引與追番指南，快速找到值得看的動畫。",
  alternates: { canonical: "/" },
  openGraph: {
    title: "本季新番動畫與播放資訊｜新番雷達",
    description: "查看本季新番動畫、作品介紹、每週播放表與追番指南。",
    url: "/",
  },
};

// Fetch Bangumi data during the request, not during Vercel's static build.
export const dynamic = "force-dynamic";

export default async function Home({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q = "" } = await searchParams;
  const query = q.trim();
  const anime = query ? await searchAnime(query) : await getSeasonAnime();
  const featured = anime[0];

  return (
    <main>
      <header className="topbar">
        <Link className="brand" href="/"><span className="brand-mark">✦</span> 新番雷達</Link>
        <nav>
          <a href="#season">本季新番</a>
          <Link href="/movies">動畫電影</Link>
          <Link href="/news">動漫新聞</Link>
          <a href="#schedule">本週播放表</a>
          <Link href="/seasons">歷年新番</Link>
          <Link href="/voice-game">台詞模仿</Link>
        </nav>
        <HeaderSearch initialQuery={query}/>
        <MobileHomeMenu />
      </header>
      {query ? (
        <section className="section search-results" id="season">
          <div className="section-head">
            <div>
              <div className="eyebrow dark-eyebrow"><span className="pulse"/> SEARCH RESULT</div>
              <h2>「{query}」的搜尋結果</h2>
              <p>{anime.length ? `找到 ${anime.length} 部作品` : "目前沒有找到符合的作品"}</p>
            </div>
          </div>
          <AnimeGrid anime={anime}/>
        </section>
      ) : (
        <>
          <HomeBannerCarousel
            featuredTitle={featured?.title || "本季作品資料"}
            posters={anime.slice(0, 4)}
          />
          <WeeklySchedule initialWeekday={getTaipeiWeekday()}/>
          <section className="section season-section" id="season">
            <div className="section-head">
              <div>
                <div className="eyebrow dark-eyebrow"><span className="pulse"/> NOW SHOWING</div>
                <h2>本季新番<span className="title-dot">.</span></h2>
                <p>快速瀏覽正在播出的動畫，挑一部加入你的待看清單。</p>
              </div>
              <Link href="/seasons" className="season-select season-archive-link"><span>想看以前的季度？</span><strong>瀏覽歷年新番 <b>↗</b></strong></Link>
            </div>
            <AnimeGrid anime={anime}/>
          </section>
          <section className="editorial" id="guide">
            <div className="editorial-art">
              <div className="editorial-circle">✦</div>
              <span className="ed-note note-top">YOUR NEXT<br/>FAVORITE</span>
              <span className="ed-note note-bottom">START HERE ↗</span>
              <div className="ed-card"><span>本季追番指南</span><strong>選一部，<br/>開啟新旅程。</strong><span className="ed-arrow">↗</span></div>
            </div>
            <div className="editorial-copy">
              <div className="eyebrow"><span className="pulse"/> THE WATCHLIST</div>
              <h2>不知道從哪部<br/><em>開始追？</em></h2>
              <p>先從觀看時間與題材縮小範圍，再讀故事核心、確認評分來源，選一部值得試看的作品。</p>
              <Link href="/guide" className="text-link">閱讀完整追番指南 <span>↗</span></Link>
            </div>
          </section>
        </>
      )}
      <div id="about"><SiteFooter/></div>
      <AnimeFinderWidget />
    </main>
  );
}

function getTaipeiWeekday() {
  const day = new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "Asia/Taipei" }).format(new Date());
  return ({ Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 } as Record<string, number>)[day] || 1;
}
