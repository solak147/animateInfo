import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getAniListInfo, getAnimeById, getAnimeComments, getAnimeCredits, getAnimeTrailer, getRelatedAnime } from "@/lib/bangumi";
import { AnimeCredits } from "@/components/anime-credits";
import { AnimeThemes } from "@/components/anime-themes";
import { RelatedAnimeSidebar } from "@/components/related-anime";
import { SiteFooter } from "@/components/site-footer";

export const revalidate = 3600;
type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const anime = await getAnimeById(id);
  if (!anime) return { title: "找不到作品" };
  const description = anime.description.slice(0, 155) || `${anime.title}動畫介紹、故事大綱、播出資訊與觀眾評分。`;
  return {
    title: `${anime.title}｜動畫介紹、故事大綱與播出資訊`,
    description,
    alternates: { canonical: `/anime/${anime.id}` },
    openGraph: { title: `${anime.title}｜新番雷達`, description, images: anime.coverImage ? [anime.coverImage] : [] },
  };
}

export default async function AnimePage({ params }: Props) {
  const { id } = await params;
  const anime = await getAnimeById(id);
  if (!anime) notFound();
  const [credits, trailer, comments, relatedAnime, aniListInfo] = await Promise.all([
    getAnimeCredits(id),
    getAnimeTrailer(anime),
    getAnimeComments(id),
    getRelatedAnime(id),
    getAniListInfo(anime),
  ]);
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
  const pageUrl = `${siteUrl}/anime/${anime.id}`;
  const structuredData = {
    "@context": "https://schema.org",
    "@type": "TVSeries",
    name: anime.title,
    description: anime.description,
    image: anime.coverImage,
    numberOfEpisodes: anime.episodes || undefined,
    genre: anime.genres,
    url: pageUrl,
  };
  const breadcrumbData = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "首頁", item: siteUrl },
      { "@type": "ListItem", position: 2, name: "歷年季度", item: `${siteUrl}/seasons` },
      { "@type": "ListItem", position: 3, name: anime.title, item: pageUrl },
    ],
  };

  return (
    <main className="detail-page">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData).replace(/</g, "\\u003c") }}/>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbData).replace(/</g, "\\u003c") }}/>
      <header className="topbar">
        <Link className="brand" href="/"><span className="brand-mark">✦</span> 新番雷達</Link>
        <nav><Link href="/#season">本季新番</Link><Link href="/movies">動畫電影</Link><Link href="/news">動漫新聞</Link><Link href="/seasons">歷年新番</Link></nav>
        <Link className="nav-cta" href="/">回到首頁 <span>↗</span></Link>
      </header>
      <div className="detail-hero" style={anime.bannerImage ? { backgroundImage: `linear-gradient(90deg,rgba(16,18,38,.96),rgba(16,18,38,.65)),url(${anime.bannerImage})` } : undefined}>
        <div className="detail-inner">
          <div className="detail-cover"><img src={anime.coverImage} alt={`${anime.title}動畫主視覺`}/></div>
          <div className="detail-copy">
            <div className="eyebrow"><span className="pulse"/> ANIME SPOTLIGHT</div>
            <h1>{anime.title}</h1>
            {anime.englishTitle && anime.englishTitle !== anime.title && <p className="detail-alt-title">{anime.englishTitle}</p>}
            <div className="detail-tags">{anime.genres.map(genre => <span key={genre}>{genre}</span>)}</div>
            <p className="detail-description">{anime.description || "作品故事簡介即將更新。"}</p>
            <div className="detail-info-strip" aria-label="作品資料摘要與製作資訊">
              <section className="anime-facts-summary">
                <small>作品資料摘要</small>
                <p>《{anime.title}》為{anime.seasonYear ? `${anime.seasonYear} 年` : ""}{seasonLabel(anime.season)}動畫作品{anime.genres.length ? `，類型包含${anime.genres.slice(0, 4).join("、")}` : ""}。{anime.episodes ? `全作共 ${anime.episodes} 集。` : "集數資料尚未公布。"}{anime.score ? `目前 Bangumi 評分為 ${anime.score.toFixed(1)} 分（滿分 10 分）。` : "目前尚無 Bangumi 評分。"}</p>
              </section>
              <div className="detail-facts">
                <div><small>播出季度</small><strong>{anime.seasonYear} {seasonLabel(anime.season)}</strong></div>
                <div><small>集數</small><strong>{anime.episodes || "待定"}</strong></div>
                <div><small>Bangumi 評分</small><strong>★ {anime.score ? anime.score.toFixed(1) : "尚無"}</strong></div>
              </div>
              <div className="anilist-production">
                <div><small>製作公司</small><strong>{aniListInfo.studios.map(studio => studio.name).join("、") || "資料待補"}</strong></div>
                <div><small>主要製作人員</small><strong>{aniListInfo.staff.slice(0, 4).map(staff => staff.name).join("、") || "資料待補"}</strong></div>
                {aniListInfo.nextEpisode && aniListInfo.nextAirAt && <div><small>下一集播出</small><strong>第 {aniListInfo.nextEpisode} 集 · {formatNextAiring(aniListInfo.nextAirAt)}</strong></div>}
              </div>
            </div>
            <div className="detail-links">
              <a className="button-primary" href={anime.siteUrl} target="_blank" rel="noreferrer">在 Bangumi 查看作品 <span>↗</span></a>
              {anime.officialUrl && <a className="button-secondary" href={anime.officialUrl} target="_blank" rel="noreferrer">動畫官方網站 <span>↗</span></a>}
            </div>
          </div>
        </div>
      </div>
      <div className="detail-body-layout">
        <div className="detail-main-content">
          {aniListInfo.streamingEpisodes.length > 0 && <section className="streaming-section">
            <div className="eyebrow dark-eyebrow"><span className="pulse"/> STREAMING PLATFORMS</div>
            <h2>《{anime.title}》串流平台</h2>
            <div className="streaming-links">{aniListInfo.streamingEpisodes.map((episode, index) => <a key={`${episode.url}-${index}`} href={episode.url} target="_blank" rel="noopener noreferrer">
              <strong>{episode.site}</strong><span>{episode.title} ↗</span>
            </a>)}</div>
            <p className="streaming-source">觀看連結由 AniList 提供，實際可觀看地區依各平台規定為準。</p>
          </section>}
          {trailer && <section className="trailer-section">
            <div className="eyebrow dark-eyebrow"><span className="pulse"/> ANIME TRAILER</div>
            <h2>《{anime.title}》動畫 PV</h2>
            <div className="trailer-frame"><iframe src={trailer.embedUrl} title={`${anime.title} 動畫 PV`} loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen/></div>
            <a className="trailer-source" href={trailer.url} target="_blank" rel="noreferrer">前往影片平台觀看 ↗</a>
          </section>}
          <AnimeThemes title={anime.englishTitle || anime.title} alternateTitle={anime.title} year={anime.seasonYear}/>
          <AnimeCredits credits={credits}/>
          <section className="bangumi-comments">
            <div className="comments-heading">
              <div><div className="eyebrow dark-eyebrow"><span className="pulse"/> BANGUMI COMMENTS</div><h2>Bangumi 吐槽</h2><p>內容來自 Bangumi 條目吐槽箱；查看完整內容或發表吐槽請前往 Bangumi。</p></div>
              <a className="button-secondary" href={`${anime.siteUrl}/comments`} target="_blank" rel="noreferrer">前往 Bangumi 吐槽箱 ↗</a>
            </div>
            {comments.length ? <div className="review-list">{comments.map(comment => <article className="review-card" key={comment.id}>
              <div className="review-meta"><strong>{comment.author}</strong>{comment.score !== null && <span>★ {comment.score}</span>}</div>
              <p className="review-content">{comment.content}</p>
            </article>)}</div> : <div className="reviews-empty"><p>目前無法載入吐槽，或這部作品尚無公開吐槽。</p><a href={`${anime.siteUrl}/comments`} target="_blank" rel="noreferrer">到 Bangumi 查看或發表吐槽 ↗</a></div>}
          </section>
        </div>
        <RelatedAnimeSidebar anime={relatedAnime}/>
      </div>
      <footer className="detail-footer"><p>作品基本資料、簡介與評分由 <a href={anime.siteUrl} target="_blank" rel="noreferrer">Bangumi</a> 提供；動畫 PV 由 AniList 提供，OP/ED 資料由 AnimeThemes 提供。資料依來源更新，評分可能變動。</p><span>© 2026 新番雷達</span></footer>
      <SiteFooter/>
    </main>
  );
}

function seasonLabel(season: string) {
  return ({ WINTER: "冬季", SPRING: "春季", SUMMER: "夏季", FALL: "秋季" } as Record<string, string>)[season] || season;
}

function formatNextAiring(unixSeconds: number) {
  return new Intl.DateTimeFormat("zh-TW", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Taipei" }).format(new Date(unixSeconds * 1000));
}
