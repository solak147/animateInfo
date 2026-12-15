"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

type Props = {
  previousYear: number | null;
  nextYear: number | null;
  selectedYear: number;
  currentYear: number;
};

export function MovieYearSwitcher({ previousYear, nextYear, selectedYear, currentYear }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [loading, setLoading] = useState(false);
  const [loadingYear, setLoadingYear] = useState<number | null>(null);
  const targetUrl = useRef<string | null>(null);
  const fallbackTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const years = Array.from({ length: currentYear - 1960 + 1 }, (_, index) => currentYear - index);

  useEffect(() => {
    if (!targetUrl.current) return;
    const currentUrl = `${pathname}${searchParams.toString() ? `?${searchParams.toString()}` : ""}`;
    if (currentUrl === targetUrl.current) {
      setLoading(false);
      setLoadingYear(null);
      targetUrl.current = null;
      if (fallbackTimer.current) clearTimeout(fallbackTimer.current);
    }
  }, [pathname, searchParams]);

  useEffect(() => {
    return () => {
      if (fallbackTimer.current) clearTimeout(fallbackTimer.current);
    };
  }, []);

  function navigate(href: string, year: number | null = null) {
    if (loading) return;
    setLoadingYear(year);
    setLoading(true);
    targetUrl.current = href;
    if (fallbackTimer.current) clearTimeout(fallbackTimer.current);
    fallbackTimer.current = setTimeout(() => {
      setLoading(false);
      setLoadingYear(null);
      targetUrl.current = null;
    }, 15000);
    router.push(href);
  }

  return (
    <>
      <div className="season-page-nav" aria-label="切換電影年份">
        {previousYear ? <button type="button" onClick={() => navigate(`/movies?year=${previousYear}`, previousYear)}>← {previousYear}</button> : <span />}
        <button type="button" onClick={() => navigate("/movies")}>回到今年度 ↗</button>
        {nextYear ? <button type="button" onClick={() => navigate(`/movies?year=${nextYear}`, nextYear)}>{nextYear} →</button> : <span />}
      </div>
      <details className="movie-year-picker">
        <summary>展開所有年度 <span>{selectedYear}</span><b>＋</b></summary>
        <div className="movie-year-grid" aria-label="選擇電影年份">
          {years.map(year => (
            <button
              type="button"
              key={year}
              className={year === selectedYear ? "active" : undefined}
              aria-current={year === selectedYear ? "page" : undefined}
              onClick={() => navigate(year === currentYear ? "/movies" : `/movies?year=${year}`, year)}
            >
              {year}
            </button>
          ))}
        </div>
      </details>
      {loading && (
        <div className="movie-loading-overlay" role="status" aria-live="polite" aria-label="正在切換年度電影資料">
          <div className="movie-loading-panel">
            <span className="movie-loading-spinner"/>
            <strong>{loadingYear ? `正在載入 ${loadingYear} 年電影資料` : "正在載入今年電影資料"}</strong>
          </div>
        </div>
      )}
    </>
  );
}
