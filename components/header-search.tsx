"use client";

import { useRef, useState } from "react";

export function HeaderSearch({ initialQuery }: { initialQuery: string }) {
  const [query, setQuery] = useState(initialQuery);
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <form className="header-search-form" action="/" method="get">
      <input
        ref={inputRef}
        type="search"
        name="q"
        value={query}
        onChange={event => setQuery(event.target.value)}
        placeholder="搜尋動畫"
        aria-label="搜尋動畫"
      />
      <button type="submit" aria-label="搜尋">⌕</button>
      {query && <button
        className="search-clear"
        type="button"
        aria-label="清除搜尋文字"
        onClick={() => {
          setQuery("");
          inputRef.current?.focus();
        }}
      >×</button>}
    </form>
  );
}
