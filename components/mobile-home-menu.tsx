"use client";

import Link from "next/link";
import { createPortal } from "react-dom";
import { useEffect, useState } from "react";

export function MobileHomeMenu() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", closeOnEscape);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", closeOnEscape);
      document.body.style.overflow = "";
    };
  }, [open]);

  return (
    <div className="mobile-home-menu">
      <button className="mobile-menu-trigger" type="button" aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        <span /><span /><span />
      </button>
      {open && typeof document !== "undefined" && createPortal(
        <div className="mobile-menu-layer">
          <button className="mobile-menu-backdrop" type="button" aria-label="Close menu" onClick={() => setOpen(false)} />
          <nav className="mobile-menu-panel" aria-label="Site navigation">
            <div className="mobile-menu-heading"><strong>&#x529F;&#x80FD;&#x9078;&#x55AE;</strong><button type="button" onClick={() => setOpen(false)} aria-label="Close">x</button></div>
            <a href="#season" onClick={() => setOpen(false)}>&#x672C;&#x5B63;&#x65B0;&#x756A; <span>&#8599;</span></a>
            <Link href="/movies" onClick={() => setOpen(false)}>&#x52D5;&#x756B;&#x96FB;&#x5F71; <span>&#8599;</span></Link>
            <Link href="/news" onClick={() => setOpen(false)}>&#x52D5;&#x6F2B;&#x65B0;&#x805E; <span>&#8599;</span></Link>
            <a href="#schedule" onClick={() => setOpen(false)}>&#x672C;&#x9031;&#x64AD;&#x653E;&#x8868; <span>&#8599;</span></a>
            <Link href="/seasons" onClick={() => setOpen(false)}>&#x6B77;&#x5E74;&#x65B0;&#x756A; <span>&#8599;</span></Link>
            <Link href="/voice-game" onClick={() => setOpen(false)}>&#x53F0;&#x8A5E;&#x6A21;&#x4EFF; <span>&#8599;</span></Link>
          </nav>
        </div>,
        document.body,
      )}
    </div>
  );
}
