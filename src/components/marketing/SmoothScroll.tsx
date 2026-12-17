"use client";

import { useEffect, type ReactNode } from "react";
import Lenis from "lenis";

const HEADER_HEIGHT = 72;
const TALL_SECTION_TOP_GAP = 28;

/**
 * Finds the first rendered (non-`display: none`) direct child of a section so
 * responsive sections that render separate mobile/desktop subtrees (e.g.
 * `lg:hidden` + `hidden lg:block`) never measure a hidden `0×0` child.
 */
function getVisibleContentEl(sectionEl: HTMLElement): HTMLElement {
  for (const child of Array.from(sectionEl.children)) {
    const el = child as HTMLElement;
    const rect = el.getBoundingClientRect();
    if (rect.width > 0 || rect.height > 0) {
      return el;
    }
  }
  return sectionEl;
}

/**
 * Computes a scroll target that vertically centers the section's inner content
 * inside the visible viewport beneath the sticky header (or aligns cleanly near
 * the top with balanced breathing room when the section is taller than the viewport).
 */
function getCenteredSectionTop(sectionEl: HTMLElement): number {
  const contentEl = getVisibleContentEl(sectionEl);
  const rect = contentEl.getBoundingClientRect();
  const absoluteTop = rect.top + window.scrollY;
  const availableHeight = window.innerHeight - HEADER_HEIGHT;

  if (rect.height > 0 && rect.height <= availableHeight) {
    const centeredOffset = (availableHeight - rect.height) / 2;
    return Math.max(0, Math.round(absoluteTop - HEADER_HEIGHT - centeredOffset));
  }

  return Math.max(
    0,
    Math.round(absoluteTop - HEADER_HEIGHT - TALL_SECTION_TOP_GAP)
  );
}

function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    window.requestAnimationFrame(() => resolve());
  });
}

export function SmoothScroll({ children }: { children: ReactNode }) {
  useEffect(() => {
    const prefersReducedMotion = window.matchMedia?.(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    let lenis: Lenis | null = null;
    let rafId = 0;
    let transitionToken = 0;
    let activeAnimations: Animation[] = [];

    const cancelActiveAnimations = () => {
      for (const anim of activeAnimations) {
        try {
          anim.cancel();
        } catch {
          // Ignore already-finished animations
        }
      }
      activeAnimations = [];
    };

    if (!prefersReducedMotion) {
      lenis = new Lenis({
        duration: 1.05,
        easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
        smoothWheel: true,
        touchMultiplier: 1.4,
      });

      const raf = (time: number) => {
        lenis?.raf(time);
        rafId = window.requestAnimationFrame(raf);
      };
      rafId = window.requestAnimationFrame(raf);
    }

    /**
     * Smoothly jumps directly to an anchor destination without scrubbing through
     * intermediate long sticky scrollytelling tracks (no hyperspeed flash and no
     * harsh ghost-jump): softly dissolves page content beneath the pinned navbar,
     * silently repositions scroll, and gently settles the target section in.
     */
    const transitionJumpTo = async (
      targetY: number,
      arriveEl: HTMLElement | null
    ) => {
      const myToken = ++transitionToken;
      cancelActiveAnimations();

      // If reduced motion or already practically at the destination, settle directly
      if (prefersReducedMotion || Math.abs(targetY - window.scrollY) < 48) {
        if (lenis && !prefersReducedMotion) {
          lenis.scrollTo(targetY, { duration: 0.45 });
        } else {
          window.scrollTo({ top: targetY, behavior: "auto" });
        }
        return;
      }

      const fadeTargets = [
        document.querySelector<HTMLElement>("main"),
        document.querySelector<HTMLElement>("footer"),
      ].filter((node): node is HTMLElement => Boolean(node));

      // Phase 1: Soft departure dissolve (navbar stays steady on top)
      const outAnims = fadeTargets.map((node) =>
        node.animate([{ opacity: 1 }, { opacity: 0 }], {
          duration: 120,
          easing: "cubic-bezier(0.4, 0, 1, 1)",
          fill: "forwards",
        })
      );
      activeAnimations = outAnims;

      await Promise.allSettled(outAnims.map((anim) => anim.finished));
      if (myToken !== transitionToken) return;

      // Phase 2: Silent instant jump (completely skips intermediate scroll tracks)
      if (lenis) {
        lenis.stop();
        lenis.scrollTo(targetY, { immediate: true, force: true });
        window.scrollTo({ top: targetY, behavior: "auto" });
        lenis.start();
      } else {
        window.scrollTo({ top: targetY, behavior: "auto" });
      }

      // Let the browser commit scroll position & IntersectionObservers before reveal
      await nextFrame();
      if (myToken !== transitionToken) return;

      // Phase 3: Graceful fade-in + subtle vertical settle on the arrived container
      const inAnims: Animation[] = fadeTargets.map((node) =>
        node.animate([{ opacity: 0 }, { opacity: 1 }], {
          duration: 240,
          easing: "cubic-bezier(0.16, 1, 0.3, 1)",
        })
      );

      // Atomically release departure fill after reveal animations take priority
      for (const anim of outAnims) {
        anim.cancel();
      }

      if (arriveEl) {
        const settleAnim = arriveEl.animate(
          [
            { opacity: 0.15, transform: "translate3d(0, 14px, 0) scale(0.992)" },
            { opacity: 1, transform: "translate3d(0, 0, 0) scale(1)" },
          ],
          {
            duration: 300,
            easing: "cubic-bezier(0.16, 1, 0.3, 1)",
          }
        );
        inAnims.push(settleAnim);
      }

      activeAnimations = inAnims;
      await Promise.allSettled(inAnims.map((anim) => anim.finished));
      if (myToken === transitionToken) {
        activeAnimations = [];
      }
    };

    const handleAnchorClick = (event: MouseEvent) => {
      const target = (event.target as HTMLElement | null)?.closest(
        'a[href^="#"]'
      ) as HTMLAnchorElement | null;
      if (!target) return;

      const hash = target.getAttribute("href");
      if (!hash) return;

      if (hash === "#" || hash === "#top") {
        event.preventDefault();
        const heroEl = document.querySelector<HTMLElement>("main > section");
        void transitionJumpTo(0, heroEl);
        return;
      }

      const el = document.querySelector<HTMLElement>(hash);
      if (!el) return;

      event.preventDefault();
      const targetY = getCenteredSectionTop(el);
      const arriveEl = getVisibleContentEl(el);
      void transitionJumpTo(targetY, arriveEl);
    };

    document.addEventListener("click", handleAnchorClick);

    return () => {
      transitionToken++;
      cancelActiveAnimations();
      document.removeEventListener("click", handleAnchorClick);
      if (rafId) {
        window.cancelAnimationFrame(rafId);
      }
      lenis?.destroy();
    };
  }, []);

  return <>{children}</>;
}
