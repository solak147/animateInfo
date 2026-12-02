"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";

export function HomeKeepAlive({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const isHome = pathname === "/";
  const home = useRef<ReactNode | null>(isHome ? children : null);
  const hasHome = useRef(isHome);
  const wasHome = useRef(isHome);
  const homeScrollY = useRef(0);
  const leavingHome = useRef(false);
  const previousPathname = useRef(pathname);

  if (isHome && (!hasHome.current || wasHome.current)) {
    home.current = children;
    hasHome.current = true;
  }
  wasHome.current = isHome;

  useEffect(() => {
    const returnedHome = pathname === "/" && previousPathname.current !== "/";
    previousPathname.current = pathname;

    if (returnedHome) {
      const restoreY = homeScrollY.current;
      let secondFrame = 0;
      const firstFrame = requestAnimationFrame(() => {
        secondFrame = requestAnimationFrame(() => {
          if (!window.location.hash) {
            window.scrollTo({ top: restoreY, behavior: "instant" });
          }
          leavingHome.current = false;
          homeScrollY.current = window.scrollY;
        });
      });
      return () => {
        cancelAnimationFrame(firstFrame);
        cancelAnimationFrame(secondFrame);
      };
    }

    if (pathname !== "/") leavingHome.current = true;
  }, [pathname]);

  useEffect(() => {
    if (!isHome) return;

    const saveScrollPosition = () => {
      if (!leavingHome.current) homeScrollY.current = window.scrollY;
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
      if (destination.origin === window.location.origin && destination.pathname !== "/") {
        homeScrollY.current = window.scrollY;
        leavingHome.current = true;
      }
    };

    window.addEventListener("scroll", saveScrollPosition, { passive: true });
    document.addEventListener("click", saveBeforeNavigation, true);
    saveScrollPosition();
    return () => {
      window.removeEventListener("scroll", saveScrollPosition);
      document.removeEventListener("click", saveBeforeNavigation, true);
    };
  }, [isHome]);

  return (
    <>
      {hasHome.current && (
        <div
          aria-hidden={!isHome}
          style={{ display: isHome ? "contents" : "none" }}
        >
          {home.current}
        </div>
      )}
      {!isHome && children}
    </>
  );
}
