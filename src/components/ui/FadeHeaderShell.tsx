"use client";

import { useEffect, useState, type ReactNode } from "react";

type FadeHeaderSurface = "canvas" | "dashboard" | "white";

const SURFACE_STYLES: Record<
  FadeHeaderSurface,
  { scrolledBg: string; fadeEdge: string }
> = {
  canvas: {
    scrolledBg: "bg-[#FAF8FF]/88 backdrop-blur-md",
    fadeEdge: "from-[#FAF8FF]/92 via-[#FAF8FF]/45 to-transparent",
  },
  dashboard: {
    scrolledBg: "bg-[#F8FAFC]/88 dark:bg-[#0C1014]/90 backdrop-blur-md",
    fadeEdge:
      "from-[#F8FAFC]/92 via-[#F8FAFC]/45 dark:from-[#0C1014]/92 dark:via-[#0C1014]/45 to-transparent",
  },
  white: {
    scrolledBg: "bg-white/88 dark:bg-[#0C1014]/90 backdrop-blur-md",
    fadeEdge:
      "from-white/92 via-white/45 dark:from-[#0C1014]/92 dark:via-[#0C1014]/45 to-transparent",
  },
};

interface FadeHeaderShellProps {
  surface?: FadeHeaderSurface;
  className?: string;
  suppressFade?: boolean;
  children: ReactNode;
}

/**
 * Shared sticky header shell matching the Qoncepto landing navbar:
 * transparent at the top of the page, smoothly shifting to a frosted canvas
 * backdrop with a soft fade-out bottom edge (no solid border) on scroll.
 */
export function FadeHeaderShell({
  surface = "canvas",
  className = "",
  suppressFade = false,
  children,
}: FadeHeaderShellProps) {
  const [isScrolled, setIsScrolled] = useState(false);

  useEffect(() => {
    const syncScroll = () => {
      setIsScrolled(window.scrollY > 10);
    };
    syncScroll();
    window.addEventListener("scroll", syncScroll, { passive: true });
    return () => window.removeEventListener("scroll", syncScroll);
  }, []);

  const palette = SURFACE_STYLES[surface];

  return (
    <header
      className={`sticky top-0 z-40 w-full transition-colors duration-300 ${
        isScrolled ? palette.scrolledBg : "bg-transparent"
      } ${className}`}
    >
      {children}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-x-0 top-full h-8 bg-gradient-to-b ${palette.fadeEdge} transition-opacity duration-300 ${
          isScrolled && !suppressFade ? "opacity-100" : "opacity-0"
        }`}
      />
    </header>
  );
}
