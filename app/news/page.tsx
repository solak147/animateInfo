import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter } from "@/components/site-footer";
import "./news.css";

export const revalidate = 900;

export const metadata: Metadata = {
  title: "動漫新聞",
  description: "透過巴哈姆特 GNN 新聞只整理最新動畫、漫畫與 ACG 相關報導。",
  alternates: { canonical: "/news" },
};

type NewsItem = {
  title: string;
  pubDate: string;
  link: string;
  thumbnail: string;
  description: string;
  categories: string[];
};

type RssResponse = {
  status: string;
  items?: NewsItem[];
};

const GNN_RSS_URL = "https://gnn.gamer.com.tw/rss_utf8.xml";
const RSS2JSON_URL = `https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(GNN_RSS_URL)}&count=100`;

async function getNews(year: number, month: number): Promise<NewsItem[]> {
  try {
    const acgNews = await getAcgCategoryNews(year, month);
    if (acgNews.length) return acgNews;

    const response = await fetch(RSS2JSON_URL, {
      next: { revalidate: 900 },
      headers: { Accept: "application/json" },
    });
    if (!response.ok) return [];

    const data = (await response.json()) as RssResponse;
    if (data.status !== "ok" || !Array.isArray(data.items)) return [];

    const items = await Promise.all(
      data.items.map(async (item) => ({
        ...item,
        thumbnail: await findArticleThumbnail(item),
        description: cleanDescription(item.description),
      })),
    );

    return items;
  } catch {
    return [];
  }

  async function findArticleThumbnail(item: NewsItem) {
    if (item.thumbnail) return item.thumbnail;

    try {
      const response = await fetch(item.link, {
        next: { revalidate: 900 },
        headers: { Accept: "text/html" },
      });
      if (!response.ok) return "";

      const html = await response.text();
      const ogImage =
        html.match(/<meta[^>]+(?:property|name)=["'](?:og:image|twitter:image)["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
        html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["'](?:og:image|twitter:image)["']/i)?.[1];

      if (!ogImage) return "";
      return ogImage.startsWith("//") ? `https:${ogImage}` : ogImage;
    } catch {
      return "";
    }
  }

  async function getAcgCategoryNews(year: number, month: number): Promise<NewsItem[]> {
    try {
      const response = await fetch(`https://acg.gamer.com.tw/news.php?yy=${year}&mm=${month}&p=ANIME`, {
        next: { revalidate: 900 },
        headers: { Accept: "text/html" },
      });
      if (!response.ok) return [];

      const html = await response.text();
      const matches = [...html.matchAll(/platform-tag_list platform-acg">動漫<\/div>\s*<a href="\/\/gnn\.gamer\.com\.tw\/detail\.php\?sn=(\d+)">([^<]+)<\/a>/gi)];
      const seen = new Set<string>();

      return matches.flatMap((match) => {
        const id = match[1];
        const title = decodeHtml(match[2].trim());
        if (!id || seen.has(id)) return [];
        seen.add(id);

        const titleIndex = match.index ?? 0;
        const dateMatches = [...html.slice(0, titleIndex).matchAll(/<p class="GN-lbox2A">([^<]+)<\/p>/gi)];
        const pubDate = dateMatches.at(-1)?.[1].trim() || "";

        const nearbyHtml = html.slice(Math.max(0, titleIndex - 1200), titleIndex);
        const imageMatches = [...nearbyHtml.matchAll(/<img[^>]+src="(https:\/\/p2\.bahamut\.com\.tw\/[^"]+)"/gi)];
        const thumbnail = imageMatches.at(-1)?.[1] || "";

        const descriptionMatch = html.slice(titleIndex).match(/<p class="GN-lbox2C">\s*([\s\S]*?)\s*<a href=/i);
        const description = cleanDescription(descriptionMatch?.[1] || "");

        return [{
          title,
          pubDate,
          link: `https://gnn.gamer.com.tw/detail.php?sn=${id}`,
          thumbnail,
          description,
          categories: ["動漫"],
        }];
      });
    } catch {
      return [];
    }
  }

  function decodeHtml(value: string) {
    return value
      .replace(/&amp;/gi, "&")
      .replace(/&quot;/gi, '"')
      .replace(/&#39;/gi, "'")
      .replace(/&lt;/gi, "<")
      .replace(/&gt;/gi, ">")
      .replace(/&nbsp;/gi, " ");
  }

  async function getAcgArticleIds() {
    try {
      const response = await fetch("https://gnn.gamer.com.tw/index.php", {
        next: { revalidate: 900 },
        headers: { Accept: "text/html" },
      });
      if (!response.ok) return new Set<string>();

      const html = await response.text();
      const ids = new Set<string>();
      const matches = html.matchAll(/platform-acg[\s\S]{0,300}?detail\.php\?sn=(\d+)/gi);
      for (const match of matches) ids.add(match[1]);
      return ids;
    } catch {
      return new Set<string>();
    }
  }

  function getArticleId(link: string) {
    try {
      return new URL(link).searchParams.get("sn") || "";
    } catch {
      return link.match(/sn=(\d+)/)?.[1] || "";
    }
  }
}

function findThumbnail(thumbnail: string, description: string) {
  if (thumbnail) return thumbnail;
  const match = description.match(/<img[^>]+src=["']([^"']+)["']/i);
  return match?.[1] || "";
}

function cleanDescription(description: string) {
  return description
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function formatNewsDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("zh-TW", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Taipei",
  }).format(date);
}

type NewsPageProps = {
  searchParams: Promise<{ page?: string; year?: string; month?: string }>;
};

export default async function NewsPage({ searchParams }: NewsPageProps) {
  const params = await searchParams;
  const currentYear = new Date().getFullYear();
  const currentMonth = new Date().getMonth() + 1;
  const year = Math.min(currentYear, Math.max(2000, Number(params.year) || currentYear));
  const month = Math.min(12, Math.max(1, Number(params.month) || currentMonth));
  const allNews = await getNews(year, month);
  const pageSize = 12;
  const totalPages = Math.max(1, Math.ceil(allNews.length / pageSize));
  const page = Math.min(totalPages, Math.max(1, Number(params.page) || 1));
  const news = allNews.slice((page - 1) * pageSize, page * pageSize);
  const previousPage = page > 1 ? page - 1 : null;
  const nextPage = page < totalPages ? page + 1 : null;
  const monthLabel = `${year} 年 ${month} 月`;

  return (
    <main className="news-page">
      <header className="topbar">
        <Link className="brand" href="/"><span className="brand-mark">✦</span> 新番雷達</Link>
        <nav>
          <Link href="/#season">本季新番</Link>
          <Link href="/movies">動畫電影</Link>
          <Link className="active" href="/news">動漫新聞</Link>
          <Link href="/seasons">歷年新番</Link>
          <Link href="/voice-game">台詞模仿</Link>
        </nav>
        <Link className="nav-cta" href="/">回到首頁 <span>↗</span></Link>
      </header>

      <section className="news-hero">
        <div className="detail-breadcrumb"><Link href="/">首頁</Link><span> / </span>動漫新聞</div>
        <div className="eyebrow dark-eyebrow"><span className="pulse"/> BAHAMUT GNN</div>
        <h1>動漫<em>新聞快報</em></h1>
        <p>每日整理巴哈姆特 GNN 最新動畫、漫畫與 ACG 報導。</p>
        <form className="news-date-filter" action="/news" method="get">
          <label>年份
            <select name="year" defaultValue={year}>
              {Array.from({ length: currentYear - 2000 + 1 }, (_, index) => currentYear - index).map((value) => (
                <option key={value} value={value}>{value}</option>
              ))}
            </select>
          </label>
          <label>月份
            <select name="month" defaultValue={month}>
              {Array.from({ length: 12 }, (_, index) => index + 1).map((value) => (
                <option key={value} value={value}>{value} 月</option>
              ))}
            </select>
          </label>
          <button type="submit">查看</button>
        </form>
      </section>

      <section className="news-content" aria-live="polite">
        {news.length ? (
          <>
            <div className="news-list-heading">
              <h2>{monthLabel}報導</h2>
              <a href={GNN_RSS_URL} target="_blank" rel="noreferrer">RSS 來源 <span>↗</span></a>
            </div>
            <div className="news-grid">
              {news.map((item) => (
                <article className="news-card" key={item.link || item.title}>
                  <a className="news-card-link" href={item.link} target="_blank" rel="noreferrer">
                    <div className="news-image">
                      {item.thumbnail ? (
                        <img src={item.thumbnail} alt="" loading="lazy"/>
                      ) : (
                        <span className="news-image-fallback">GNN</span>
                      )}
                    </div>
                    <div className="news-card-copy">
                      <time>{formatNewsDate(item.pubDate)}</time>
                      <h3>{item.title}</h3>
                      {item.description && <p>{item.description}</p>}
                      <span className="news-read-more">閱讀原文 <b>↗</b></span>
                    </div>
                  </a>
                </article>
              ))}
            </div>
            {totalPages > 1 && (
              <nav className="news-pagination" aria-label="新聞分頁">
                {previousPage ? (
                  <Link href={`/news?year=${year}&month=${month}&page=${previousPage}`} rel="prev">← 上一頁</Link>
                ) : (
                  <span aria-disabled="true">← 上一頁</span>
                )}
                <b>{page} / {totalPages}</b>
                {nextPage ? (
                  <Link href={`/news?year=${year}&month=${month}&page=${nextPage}`} rel="next">下一頁 →</Link>
                ) : (
                  <span aria-disabled="true">下一頁 →</span>
                )}
              </nav>
            )}
          </>
        ) : (
          <div className="news-empty">
            <strong>目前暫時無法取得新聞</strong>
            <p>請稍後重新整理，或直接前往巴哈姆特 GNN 新聞網。</p>
            <a href="https://gnn.gamer.com.tw/" target="_blank" rel="noreferrer">前往巴哈姆特 GNN <span>↗</span></a>
          </div>
        )}
      </section>

      <SiteFooter />
    </main>
  );
}
