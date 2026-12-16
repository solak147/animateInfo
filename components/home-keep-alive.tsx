"use client";

import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";

type KeptPath = "/" | "/movies";

function isKeptPath(pathname: string): pathname is KeptPath {
  return pathname === "/" || pathname === "/movies";
}

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

function scrollToInstantly(top: number) {
  const html = document.documentElement;
  const previousBehavior = html.style.scrollBehavior;
  html.style.scrollBehavior = "auto";
  html.getClientRects();
  window.scrollTo(0, top);
  html.style.scrollBehavior = previousBehavior;
}

export function HomeKeepAlive({ children }: { children: ReactNode }) {
  const [restoringPath, setRestoringPath] = useState<KeptPath | null>(null);
  const pathname = usePathname();
  const keptPath = isKeptPath(pathname) ? pathname : null;
  const pages = useRef<Partial<Record<KeptPath, ReactNode>>>({});
  const hasPage = useRef<Record<KeptPath, boolean>>({ "/": false, "/movies": false });
  const lastRenderedPath = useRef(pathname);
  const scrollPositions = useRef<Record<KeptPath, number>>({ "/": 0, "/movies": 0 });
  const leavingKeptPage = useRef(false);
  const previousPathname = useRef(pathname);

  if (keptPath && (!hasPage.current[keptPath] || lastRenderedPath.current === pathname)) {
    pages.current[keptPath] = children;
    hasPage.current[keptPath] = true;
  }
  lastRenderedPath.current = pathname;

  useIsomorphicLayoutEffect(() => {
    const previousScrollRestoration = window.history.scrollRestoration;
    window.history.scrollRestoration = "manual";
    return () => {
      window.history.scrollRestoration = previousScrollRestoration;
    };
  }, []);

  useIsomorphicLayoutEffect(() => {
    const previousPath = previousPathname.current;
    const returnedPath = keptPath && !isKeptPath(previousPath) ? keptPath : null;
    const leftKeptPath = isKeptPath(previousPath) && !keptPath ? previousPath : null;
    previousPathname.current = pathname;

    if (returnedPath) {
      setRestoringPath(returnedPath);
      const restoreTimer = window.setTimeout(() => {
        if (!window.location.hash) {
          scrollToInstantly(scrollPositions.current[returnedPath]);
        }
        leavingKeptPage.current = false;
        setRestoringPath(null);
      }, 250);
      return () => window.clearTimeout(restoreTimer);
    }

    if (leftKeptPath) {
      leavingKeptPage.current = true;
      setRestoringPath(leftKeptPath);
    }
  }, [keptPath, pathname]);

  useEffect(() => {
    if (!keptPath) return;

    const saveScrollPosition = () => {
      if (!leavingKeptPage.current) {
        scrollPositions.current[keptPath] = window.scrollY;
      }
    };
    const saveBeforeNavigation = (event: MouseEvent) => {
      if (
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }

      const target = event.target;
      if (!(target instanceof Element)) return;
      const link = target.closest("a[href]");
      if (!(link instanceof HTMLAnchorElement) || link.target || link.hasAttribute("download")) return;

      const destination = new URL(link.href, window.location.href);
      if (destination.origin === window.location.origin && destination.pathname !== pathname) {
        scrollPositions.current[keptPath] = window.scrollY;
        leavingKeptPage.current = true;
      }
    };

    window.addEventListener("scroll", saveScrollPosition, { passive: true });
    document.addEventListener("click", saveBeforeNavigation, true);
    saveScrollPosition();
    return () => {
      window.removeEventListener("scroll", saveScrollPosition);
      document.removeEventListener("click", saveBeforeNavigation, true);
    };
  }, [keptPath, pathname]);

  return (
    <>
      {hasPage.current["/"] && (
        <div
          aria-hidden={pathname !== "/"}
          style={{
            display: pathname === "/" ? "contents" : "none",
            visibility: pathname === "/" && restoringPath === "/" ? "hidden" : "visible",
          }}
        >
          {pages.current["/"]}
        </div>
      )}
      {hasPage.current["/movies"] && (
        <div
          aria-hidden={pathname !== "/movies"}
          style={{
            display: pathname === "/movies" ? "contents" : "none",
            visibility: pathname === "/movies" && restoringPath === "/movies" ? "hidden" : "visible",
          }}
        >
          {pages.current["/movies"]}
        </div>
      )}
      {!keptPath && children}
    </>
  );
}
