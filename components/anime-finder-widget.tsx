"use client";

import { useState } from "react";
import { AnimeFinder } from "@/components/anime-finder";

export function AnimeFinderWidget() {
  const [open, setOpen] = useState(false);

  return (
    <div className="finder-widget">
      <div
        className={`finder-widget-panel${open ? " is-open" : ""}`}
        id="anime-finder-dialog"
        aria-hidden={!open}
      >
        <AnimeFinder embedded onMinimize={() => setOpen(false)} />
      </div>
      <button
        className="finder-widget-launcher"
        type="button"
        aria-expanded={open}
        aria-controls="anime-finder-dialog"
        onClick={() => setOpen(value => !value)}
      >
        <span aria-hidden="true">{open ? "×" : "✦"}</span>
        <span>{open ? "收起搜番" : "截圖搜番"}</span>
      </button>
    </div>
  );
}
