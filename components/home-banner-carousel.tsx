"use client";

import { useEffect, useState } from "react";

type BannerAnime = {
  id: number;
  title: string;
  coverImage: string;
};

export function HomeBannerCarousel({
  featuredTitle,
  posters,
}: {
  featuredTitle: string;
  posters: BannerAnime[];
}) {
  const [activeSlide, setActiveSlide] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setActiveSlide((current) => (current + 1) % 2);
    }, 7000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <section className="banner-carousel" aria-label="首頁精選輪播">
      <div className="banner-track" style={{ transform: `translateX(-${activeSlide * 100}%)` }}>
        <a
          className="comic-banner-slide"
          href="https://comic-two-sigma.vercel.app/"
          target="_blank"
          rel="noopener noreferrer"
          aria-label="前往漫畫平台，海量漫畫精彩無限"
        >
          <img
            src="/images/comic-banner.png"
            alt="海量漫畫精彩無限，熱門漫畫經典神作每日更新"
          />
        </a>

        <div className="hero banner-anime-slide">
          <div className="hero-copy">
            <div className="eyebrow"><span className="pulse"/> YOUR ANIME RADAR <span className="eyebrow-line"/></div>
            <h1>本季新番，<br/><em>一眼就掌握。</em></h1>
            <p>從話題新作到意外神番，整理每季值得追的動畫情報。找到下一部讓你期待每週更新的作品。</p>
            <div className="hero-actions">
              <a className="button-primary" href="#season">瀏覽本季新番 <span>↓</span></a>
              <span className="season-caption">✦ {new Date().getFullYear()} 年度新番情報</span>
            </div>
          </div>
          <div className="hero-art" aria-label="本季動畫精選">
            <div className="art-orbit orbit-one"/>
            <div className="art-orbit orbit-two"/>
            <div className="art-sun"/>
            <div className="art-label"><small>SEASON DATA</small><strong>{featuredTitle || "本季作品資料"}</strong><span>依資料來源列出　✦</span></div>
            {posters.slice(0, 4).map((item, index) => (
              <div className={`float-poster poster-${index + 1}`} key={item.id}>
                <img src={item.coverImage} alt={item.title}/>
              </div>
            ))}
            <div className="spark spark-a">✳</div>
            <div className="spark spark-b">✦</div>
            <div className="spark spark-c">✧</div>
            <div className="art-sticker">今季<br/>精選</div>
          </div>
        </div>
      </div>

      <button
        className="banner-arrow banner-arrow-prev"
        type="button"
        onClick={() => setActiveSlide((current) => (current - 1 + 2) % 2)}
        aria-label="上一張輪播"
      >
        ‹
      </button>
      <button
        className="banner-arrow banner-arrow-next"
        type="button"
        onClick={() => setActiveSlide((current) => (current + 1) % 2)}
        aria-label="下一張輪播"
      >
        ›
      </button>
      <div className="banner-dots" aria-label="輪播頁碼">
        {[0, 1].map((slide) => (
          <button
            key={slide}
            type="button"
            className={activeSlide === slide ? "active" : ""}
            onClick={() => setActiveSlide(slide)}
            aria-label={`顯示第 ${slide + 1} 張輪播`}
            aria-current={activeSlide === slide ? "true" : undefined}
          />
        ))}
      </div>
    </section>
  );
}
