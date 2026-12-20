import type { MetadataRoute } from "next";
import { getSeasonAnime } from "@/lib/bangumi";

const seasons = ["WINTER", "SPRING", "SUMMER", "FALL"] as const;

// Build this sitemap when requested, so an external data provider cannot hold
// up Vercel's static build. Bangumi requests are cached and have an 8s timeout.
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/+$/, "");
  const currentYear = new Date().getFullYear();
  const years = Array.from({ length: currentYear - 1960 + 1 }, (_, index) => currentYear - index);

  // Current season anime pages provide direct discovery of the site's newest
  // content. Older anime pages remain linked from their season archive pages.
  const currentAnime = await getSeasonAnime();

  return [
    { url: `${base}/`, changeFrequency: "daily", priority: 1 },
    { url: `${base}/movies`, changeFrequency: "weekly", priority: 0.7 },
    { url: `${base}/news`, changeFrequency: "daily", priority: 0.7 },
    { url: `${base}/voice-game`, changeFrequency: "monthly", priority: 0.5 },
    { url: `${base}/identify`, changeFrequency: "monthly", priority: 0.6 },
    { url: `${base}/guide`, changeFrequency: "monthly", priority: 0.6 },
    { url: `${base}/about`, changeFrequency: "yearly", priority: 0.3 },
    { url: `${base}/contact`, changeFrequency: "yearly", priority: 0.3 },
    { url: `${base}/privacy`, changeFrequency: "yearly", priority: 0.2 },
    { url: `${base}/seasons`, changeFrequency: "monthly", priority: 0.8 },
    ...years.flatMap(year => seasons.map(season => ({
      url: `${base}/seasons/${year}/${season}`,
      changeFrequency: "weekly" as const,
      priority: 0.6,
    }))),
    ...currentAnime.map(anime => ({
      url: `${base}/anime/${anime.id}`,
      changeFrequency: "weekly" as const,
      priority: 0.7,
    })),
  ];
}
