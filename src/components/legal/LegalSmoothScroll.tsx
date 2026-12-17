"use client";

import { useEffect } from "react";
import Lenis from "lenis";

type ActiveLegalScroll = {
  lenis: Lenis;
  isDesktop: boolean;
  container: HTMLElement | null;
};

let activeLegalScroll: ActiveLegalScroll | null = null;

/**
 * Smoothly scrolls the active policy document pane (desktop `#legal-content-scroll`
 * or mobile window) to a section heading via Lenis when enabled, falling back cleanly
 * to native scrolling when reduced motion is preferred.
 */
export function scrollLegalToSection(el: HTMLElement): void {
  const scrollContainer = document.getElementById("legal-content-scroll");
  const isDesktop = window.innerWidth >= 1024;

  if (activeLegalScroll) {
    if (activeLegalScroll.isDesktop && scrollContainer) {
      const containerRect = scrollContainer.getBoundingClientRect();
      const elementRect = el.getBoundingClientRect();
      const targetScrollTop = Math.max(
        0,
        elementRect.top - containerRect.top + scrollContainer.scrollTop - 24
      );
      activeLegalScroll.lenis.scrollTo(targetScrollTop);
      return;
    }

    activeLegalScroll.lenis.scrollTo(el, { offset: -128 });
    return;
  }

  // Fallback when reduced motion is active or Lenis is not mounted
  if (scrollContainer && isDesktop) {
    const containerRect = scrollContainer.getBoundingClientRect();
    const elementRect = el.getBoundingClientRect();
    const targetScrollTop = Math.max(
      0,
      elementRect.top - containerRect.top + scrollContainer.scrollTop - 24
    );
    scrollContainer.scrollTo({ top: targetScrollTop, behavior: "auto" });
  } else {
    el.scrollIntoView({ behavior: "auto", block: "start" });
  }
}

export function LegalSmoothScroll({ activeKey }: { activeKey: string }) {
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ||
      document.documentElement.dataset.reduceMotion === "true"
    ) {
      return;
    }

    const desktopQuery = window.matchMedia("(min-width: 1024px)");
    let mainLenis: Lenis | null = null;
    let asideLenis: Lenis | null = null;
    let rafId = 0;

    const cleanupInstances = () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      if (activeLegalScroll?.lenis === mainLenis) {
        activeLegalScroll = null;
      }
      mainLenis?.destroy();
      asideLenis?.destroy();
      mainLenis = null;
      asideLenis = null;
    };

    const initInstances = () => {
      cleanupInstances();

      const scrollContainer = document.getElementById("legal-content-scroll");
      const isDesktop = desktopQuery.matches && Boolean(scrollContainer);

      if (isDesktop && scrollContainer) {
        mainLenis = new Lenis({
          wrapper: scrollContainer,
          content: scrollContainer,
          duration: 1.0,
          easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
          smoothWheel: true,
          touchMultiplier: 1.35,
        });

        activeLegalScroll = {
          lenis: mainLenis,
          isDesktop: true,
          container: scrollContainer,
        };

        // Also enable smooth wheel scrolling on the independent TOC sidebar if it overflows
        const asideEl = scrollContainer.previousElementSibling as HTMLElement | null;
        if (asideEl && asideEl.tagName === "ASIDE") {
          asideLenis = new Lenis({
            wrapper: asideEl,
            content: asideEl,
            duration: 0.9,
            easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
            smoothWheel: true,
            touchMultiplier: 1.25,
          });
        }
      } else {
        mainLenis = new Lenis({
          duration: 1.0,
          easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
          smoothWheel: true,
          touchMultiplier: 1.35,
        });

        activeLegalScroll = {
          lenis: mainLenis,
          isDesktop: false,
          container: null,
        };
      }

      const raf = (time: number) => {
        mainLenis?.raf(time);
        asideLenis?.raf(time);
        rafId = window.requestAnimationFrame(raf);
      };
      rafId = window.requestAnimationFrame(raf);
    };

    initInstances();

    // Smoothly scroll to initial URL hash (e.g., /terms#disclaimers) if present
    if (window.location.hash && window.location.hash.length > 1) {
      const targetId = decodeURIComponent(window.location.hash.slice(1));
      const hashEl = document.getElementById(targetId);
      if (hashEl) {
        window.requestAnimationFrame(() => {
          scrollLegalToSection(hashEl);
        });
      }
    }

    const handleBreakpointChange = () => {
      initInstances();
    };

    desktopQuery.addEventListener("change", handleBreakpointChange);

    return () => {
      desktopQuery.removeEventListener("change", handleBreakpointChange);
      cleanupInstances();
    };
  }, [activeKey]);

  return null;
}
