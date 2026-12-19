import type { Metadata } from "next";
import Link from "next/link";
import { AnimeGrid } from "@/components/anime-grid";
import { getMovieAnime } from "@/lib/bangumi";
import { SiteFooter } from "@/components/site-footer";
import { MovieYearSwitcher } from "@/components/movie-year-switcher";

export const revalidate = 86400;

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { year: yearParam } = await searchParams;
  const year = Number(yearParam) || new Date().getFullYear();
  return {
    title: `${year} 年動畫電影列表`,
    description: `瀏覽 ${year} 年上映的動畫電影作品，查看劇場版資訊、評分與作品簡介。`,
    alternates: { canonical: "/movies" },
  };
}

type Props = { searchParams: Promise<{ year?: string }> };

export default async function MoviesPage({ searchParams }: Props) {
  const { year: yearParam } = await searchParams;
  const currentYear = new Date().getFullYear();
  const parsedYear = Number(yearParam);
  const year = Number.isInteger(parsedYear) && parsedYear >= 1960 && parsedYear <= currentYear ? parsedYear : currentYear;
  const anime = await getMovieAnime(year);
  const previousYear = year - 1 >= 1960 ? year - 1 : null;
  const nextYear = year + 1 <= currentYear ? year + 1 : null;

  return (
    <main className="archive-page">
      <header className="topbar">
        <Link className="brand" href="/"><span className="brand-mark">✦</span> 新番雷達</Link>
        <nav>
          <Link href="/#season">本季新番</Link>
          <Link href="/movies">動畫電影</Link>
          <Link href="/news">動漫新聞</Link>
          <Link href="/seasons">歷年新番</Link>
          <Link href="/voice-game">台詞模仿</Link>
        </nav>
        <Link className="nav-cta" href="/">回到首頁 <span>↗</span></Link>
      </header>
      <section className="season-page-hero">
        <div className="detail-breadcrumb"><Link href="/">首頁</Link><span> / </span>動畫電影</div>
        <div className="eyebrow dark-eyebrow"><span className="pulse"/> ANIME MOVIES</div>
        <h1>{year} 年 <em>動畫電影</em></h1>
        <p>依 Bangumi 資料篩選劇場版作品，目前收錄 {anime.length} 部。</p>
        <MovieYearSwitcher
          previousYear={previousYear}
          nextYear={nextYear}
          selectedYear={year}
          currentYear={currentYear}
        />
      </section>
      <section className="section season-section archive-results">
        <AnimeGrid anime={anime}/>
      </section>
      <SiteFooter />
    </main>
  );
}
