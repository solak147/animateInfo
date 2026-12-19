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
          aria-label="前往漫畫平台，免費閱讀精彩漫畫"
        >
          <img
            src="/images/comic-banner.webp"
            alt="海量漫畫精彩無限，熱門漫畫、經典神作每日更新"
          />
        </a>

        <div className="hero banner-anime-slide">
          <div className="hero-copy">
            <div className="eyebrow"><span className="pulse" /> YOUR ANIME RADAR <span className="eyebrow-line" /></div>
            <h1>掌握最新動畫情報<br /><em>一次收藏所有精彩作品</em></h1>
            <p>追蹤每季新番與人氣作品，掌握最新動畫消息，輕鬆找到下一部想看的作品。</p>
            <div className="hero-actions">
              <a className="button-primary" href="#season">探索新番 <span>→</span></a>
              <span className="season-caption">{new Date().getFullYear()} 年動畫情報持續更新</span>
            </div>
          </div>
          <div className="hero-art" aria-label="精選動畫海報">
            <div className="art-orbit orbit-one" />
            <div className="art-orbit orbit-two" />
            <div className="art-sun" />
            <div className="art-label"><small>SEASON DATA</small><strong>{featuredTitle || "本季精選動畫"}</strong><span>探索本季熱門作品</span></div>
            {posters.slice(0, 4).map((item, index) => (
              <div className={`float-poster poster-${index + 1}`} key={item.id}>
                <img src={item.coverImage} alt={item.title} />
              </div>
            ))}
            <div className="spark spark-a">✦</div>
            <div className="spark spark-b">✧</div>
            <div className="spark spark-c">✦</div>
            <div className="art-sticker">本季<br />新番</div>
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
            aria-label={`切換到第 ${slide + 1} 張輪播`}
            aria-current={activeSlide === slide ? "true" : undefined}
          />
        ))}
      </div>
    </section>
  );
}
