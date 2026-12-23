"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Bookmark,
  ChevronDown,
  ChevronUp,
  Loader2,
  Maximize2,
  Minimize2,
  RotateCw,
  Scan,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type {
  PDFDocumentLoadingTask,
  PDFDocumentProxy,
  PDFPageProxy,
  RenderTask,
} from "pdfjs-dist/types/src/display/api";
import {
  useAppPreferences,
  type PdfReadingTint,
} from "@/lib/settings/preferences";

const PDF_TINT_CANVAS_CLASS: Record<PdfReadingTint, string> = {
  white: "",
  sepia: "[filter:sepia(0.24)_brightness(0.97)_contrast(0.97)]",
  dark: "[filter:invert(0.91)_hue-rotate(180deg)_contrast(0.94)_brightness(0.96)]",
};

const PDF_TINT_SHEET_BG: Record<PdfReadingTint, string> = {
  white: "bg-white",
  sepia: "bg-[#FBF6EA]",
  dark: "bg-[#161920]",
};

interface SecurePdfCanvasViewerProps {
  pdfBytes: Uint8Array | null;
  isLoading: boolean;
  error: string | null;
  studentWatermark: string;
  isBookmarked: boolean;
  onToggleBookmark: () => void;
  isFocusMode: boolean;
  onToggleFocusMode: () => void;
  onReload?: () => void;
  jumpRequest?: { page: number; seq: number } | null;
  onActivePageChange?: (pageNumber: number) => void;
  topSlot?: React.ReactNode;
  maxSheetWidth?: number;
  showFocusButton?: boolean;
}

interface PageMeta {
  pageNumber: number;
  width: number;
  height: number;
}

const MIN_ZOOM = 0.7;
const MAX_ZOOM = 2.0;
const MOBILE_MIN_ZOOM = 1.0;
const MOBILE_MAX_ZOOM = 2.5;
const MOBILE_PAGE_PILL_HIDE_MS = 5000;
const ZOOM_STEP = 0.15;
const MAX_SHEET_WIDTH = 660;
const PDF_WORKER_URL = "/pdfjs/pdf.worker.min.mjs";

interface LazyPdfSheetProps {
  pdfDoc: PDFDocumentProxy;
  meta: PageMeta;
  sheetWidth: number;
  zoom: number;
  watermarkText: string;
  scrollRoot: HTMLDivElement | null;
  pdfTint: PdfReadingTint;
  registerPageRef: (pageNumber: number, el: HTMLDivElement | null) => void;
}

/**
 * Renders a single frameless white PDF sheet onto a high-DPI HTML5 `<canvas>`
 * directly on the soft neutral canvas, mounted lazily near the viewport for smooth
 * mobile & desktop performance.
 */
function LazyPdfSheet({
  pdfDoc,
  meta,
  sheetWidth,
  zoom,
  watermarkText,
  scrollRoot,
  pdfTint,
  registerPageRef,
}: LazyPdfSheetProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [shouldRender, setShouldRender] = useState(meta.pageNumber <= 2);
  const [isRendered, setIsRendered] = useState(false);

  const aspectRatio = meta.height > 0 ? meta.height / meta.width : 1.414;
  const cssWidth = Math.max(240, Math.round(sheetWidth * zoom));
  const cssHeight = Math.round(cssWidth * aspectRatio);

  // Lazy mount/unmount near viewport (640px buffer)
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const renderObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          setShouldRender(entry.isIntersecting);
        }
      },
      {
        root: scrollRoot,
        rootMargin: "640px 0px 640px 0px",
        threshold: 0.01,
      }
    );

    renderObserver.observe(el);

    return () => {
      renderObserver.disconnect();
    };
  }, [scrollRoot]);

  // Render crisp HiDPI PDF page onto canvas (supersampled for zoom clarity)
  useEffect(() => {
    if (!shouldRender) {
      queueMicrotask(() => setIsRendered(false));
      return;
    }

    let cancelled = false;
    let renderTask: RenderTask | null = null;
    let pageProxy: PDFPageProxy | null = null;

    const renderPage = async () => {
      const canvas = canvasRef.current;
      if (!canvas) return;

      try {
        pageProxy = await pdfDoc.getPage(meta.pageNumber);
        if (cancelled) return;

        const baseViewport = pageProxy.getViewport({ scale: 1 });
        const displayScale = cssWidth / baseViewport.width;
        const maxDpr = cssWidth > 1000 ? 2 : 3;
        const dpr = Math.min(
          typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1,
          maxDpr
        );
        const viewport = pageProxy.getViewport({
          scale: displayScale * dpr,
        });

        const context = canvas.getContext("2d", { alpha: false });
        if (!context) return;

        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        canvas.style.width = `${cssWidth}px`;
        canvas.style.height = `${cssHeight}px`;

        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, canvas.width, canvas.height);

        renderTask = pageProxy.render({
          canvasContext: context,
          canvas,
          viewport,
        });

        await renderTask.promise;

        // Bake forensic student watermark directly into the canvas bitmap pixels
        // so it cannot be deleted via Inspect Element and persists in screenshots.
        if (!cancelled && watermarkText) {
          const fontSize = Math.max(12, Math.round(canvas.width * 0.02));
          context.save();
          context.font = `500 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
          context.fillStyle = "rgba(15, 23, 42, 0.065)";
          context.textAlign = "center";
          context.textBaseline = "middle";
          const anchors = [
            { x: canvas.width * 0.32, y: canvas.height * 0.24 },
            { x: canvas.width * 0.64, y: canvas.height * 0.52 },
            { x: canvas.width * 0.36, y: canvas.height * 0.78 },
          ];
          for (const anchor of anchors) {
            context.save();
            context.translate(anchor.x, anchor.y);
            context.rotate((-14 * Math.PI) / 180);
            context.fillText(watermarkText, 0, 0);
            context.restore();
          }
          context.restore();
        }

        if (!cancelled) {
          setIsRendered(true);
        }
      } catch (err) {
        const name = (err as { name?: string })?.name;
        if (name !== "RenderingCancelledException" && !cancelled) {
          console.error(
            `[SecurePdfCanvasViewer] Failed to render page ${meta.pageNumber}:`,
            err
          );
        }
      }
    };

    void renderPage();

    return () => {
      cancelled = true;
      if (renderTask) {
        try {
          renderTask.cancel();
        } catch {
          // Ignore cancel errors
        }
      }
      if (pageProxy) {
        try {
          pageProxy.cleanup();
        } catch {
          // Ignore cleanup errors
        }
      }
    };
  }, [pdfDoc, meta.pageNumber, cssWidth, cssHeight, shouldRender, watermarkText]);

  return (
    <div
      ref={(node) => {
        containerRef.current = node;
        registerPageRef(meta.pageNumber, node);
      }}
      style={{ minHeight: `${cssHeight}px` }}
      className={`relative w-full ${PDF_TINT_SHEET_BG[pdfTint]} rounded-[3px] shadow-[0_4px_24px_-4px_rgba(15,23,42,0.065),0_1px_3px_rgba(15,23,42,0.035)] ring-1 ring-slate-900/[0.04] overflow-hidden select-none`}
    >
      {shouldRender ? (
        <canvas
          ref={canvasRef}
          onContextMenu={(e) => e.preventDefault()}
          draggable={false}
          className={`block w-full h-auto transition-opacity duration-200 ${PDF_TINT_CANVAS_CLASS[pdfTint]} ${
            isRendered ? "opacity-100" : "opacity-0"
          }`}
        />
      ) : null}

      {(!shouldRender || !isRendered) && (
        <div
          className={`absolute inset-0 flex items-center justify-center ${PDF_TINT_SHEET_BG[pdfTint]}`}
        >
          <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
        </div>
      )}
    </div>
  );
}

/**
 * Ultra-minimalist, frameless narrow PDF.js canvas reader with a right-edge
 * vertical floating control pill. Preserves silent DRM copy/save/print protection
 * with zero outer frame or horizontal toolbar chrome.
 */
export function SecurePdfCanvasViewer({
  pdfBytes,
  isLoading,
  error,
  studentWatermark,
  isBookmarked,
  onToggleBookmark,
  isFocusMode,
  onToggleFocusMode,
  onReload,
  jumpRequest,
  onActivePageChange,
  topSlot,
  maxSheetWidth = MAX_SHEET_WIDTH,
  showFocusButton = true,
}: SecurePdfCanvasViewerProps) {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const { prefs: appPrefs } = useAppPreferences();
  const pdfTint = appPrefs.pdfTint;
  const [scrollRootEl, setScrollRootEl] = useState<HTMLDivElement | null>(null);
  const pageRefsMap = useRef<Map<number, HTMLDivElement>>(new Map());
  const zoomWrapperRef = useRef<HTMLDivElement | null>(null);

  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [pagesMeta, setPagesMeta] = useState<PageMeta[]>([]);
  const [parseError, setParseError] = useState<string | null>(null);
  const [isParsing, setIsParsing] = useState(false);

  const [currentPage, setCurrentPage] = useState(1);
  const currentPageRef = useRef(1);
  const [zoom, setZoom] = useState(1);
  const zoomRef = useRef(1);
  const [sheetWidth, setSheetWidth] = useState(maxSheetWidth);
  const [mobilePagePillVisible, setMobilePagePillVisible] = useState(false);
  const mobilePagePillTimerRef = useRef<number | null>(null);
  const shieldHoldTimerRef = useRef<number | null>(null);
  const shieldClearTimerRef = useRef<number | null>(null);
  const isShieldedRef = useRef(false);

  useEffect(() => {
    zoomRef.current = zoom;
  }, [zoom]);

  const revealMobilePagePill = useCallback(() => {
    setMobilePagePillVisible(true);
    if (mobilePagePillTimerRef.current !== null) {
      window.clearTimeout(mobilePagePillTimerRef.current);
    }
    mobilePagePillTimerRef.current = window.setTimeout(() => {
      mobilePagePillTimerRef.current = null;
      setMobilePagePillVisible(false);
    }, MOBILE_PAGE_PILL_HIDE_MS);
  }, []);

  useEffect(() => {
    return () => {
      if (mobilePagePillTimerRef.current !== null) {
        window.clearTimeout(mobilePagePillTimerRef.current);
      }
      if (shieldClearTimerRef.current !== null) {
        window.clearTimeout(shieldClearTimerRef.current);
      }
    };
  }, []);

  // Sub-frame (<2ms) GPU-composited blur applied ONLY to the viewport-clipped PDF viewing pane
  // (NOT the 15,000px multi-canvas inner stack and with NO fullscreen backdrop-filter stall),
  // so Chrome commits the blurred frame to DWM before OS Snipping Tool (PrtSc) freezes the screen.
  const applyShieldNow = useCallback((active: boolean) => {
    const pane = scrollContainerRef.current;
    isShieldedRef.current = active;
    if (shieldClearTimerRef.current !== null) {
      window.clearTimeout(shieldClearTimerRef.current);
      shieldClearTimerRef.current = null;
    }
    if (!pane) return;
    if (active) {
      pane.style.transition = "none";
      pane.style.filter = "blur(14px)";
    } else {
      pane.style.transition = "filter 160ms ease-out";
      pane.style.filter = "blur(0px)";
      shieldClearTimerRef.current = window.setTimeout(() => {
        shieldClearTimerRef.current = null;
        if (!isShieldedRef.current && scrollContainerRef.current) {
          scrollContainerRef.current.style.filter = "";
          scrollContainerRef.current.style.transition = "";
        }
      }, 170);
    }
  }, []);

  const dismissShieldNow = useCallback(() => {
    if (!isShieldedRef.current) return;
    if (shieldHoldTimerRef.current !== null) {
      window.clearTimeout(shieldHoldTimerRef.current);
      shieldHoldTimerRef.current = null;
    }
    applyShieldNow(false);
  }, [applyShieldNow]);

  const handleScrollContainerRef = useCallback(
    (node: HTMLDivElement | null) => {
      scrollContainerRef.current = node;
      setScrollRootEl(node);
    },
    []
  );

  const registerPageRef = useCallback(
    (pageNumber: number, el: HTMLDivElement | null) => {
      if (el) {
        pageRefsMap.current.set(pageNumber, el);
      } else {
        pageRefsMap.current.delete(pageNumber);
      }
    },
    []
  );

  // Measure available canvas width (clamped to narrow 660px document sheet)
  useEffect(() => {
    if (!scrollRootEl) return;

    const updateWidth = () => {
      const horizontalPadding = window.innerWidth < 640 ? 24 : 80;
      const available = Math.max(
        260,
        scrollRootEl.clientWidth - horizontalPadding
      );
      setSheetWidth(Math.min(available, maxSheetWidth));
    };

    updateWidth();
    const observer = new ResizeObserver(updateWidth);
    observer.observe(scrollRootEl);
    return () => observer.disconnect();
  }, [scrollRootEl, isFocusMode, maxSheetWidth]);

  // Mobile two-finger pinch-to-zoom (60fps GPU scale preview -> crisp PDF.js re-render on release)
  // plus auto-hiding mobile bottom-right page pill reveal on scroll.
  useEffect(() => {
    if (!scrollRootEl) return;

    let pinch: {
      startDist: number;
      startZoom: number;
      targetZoom: number;
      midX: number;
      midY: number;
      startScrollLeft: number;
      startScrollTop: number;
    } | null = null;

    const getTouchDistance = (t0: Touch, t1: Touch) =>
      Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 2) return;
      const [t0, t1] = [e.touches[0], e.touches[1]];
      const dist = getTouchDistance(t0, t1);
      if (dist < 10) return;

      const rect = scrollRootEl.getBoundingClientRect();
      const midX = (t0.clientX + t1.clientX) / 2 - rect.left;
      const midY = (t0.clientY + t1.clientY) / 2 - rect.top;

      pinch = {
        startDist: dist,
        startZoom: zoomRef.current,
        targetZoom: zoomRef.current,
        midX,
        midY,
        startScrollLeft: scrollRootEl.scrollLeft,
        startScrollTop: scrollRootEl.scrollTop,
      };

      const wrapper = zoomWrapperRef.current;
      if (wrapper) {
        const wRect = wrapper.getBoundingClientRect();
        const originX = Math.max(0, (t0.clientX + t1.clientX) / 2 - wRect.left);
        const originY = Math.max(0, (t0.clientY + t1.clientY) / 2 - wRect.top);
        wrapper.style.transformOrigin = `${originX}px ${originY}px`;
        wrapper.style.willChange = "transform";
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!pinch || e.touches.length !== 2) return;
      e.preventDefault();
      const dist = getTouchDistance(e.touches[0], e.touches[1]);
      if (dist < 10) return;

      const rawZoom = pinch.startZoom * (dist / pinch.startDist);
      const clamped = Math.min(MOBILE_MAX_ZOOM, Math.max(MOBILE_MIN_ZOOM, rawZoom));
      pinch.targetZoom = clamped;

      const visualScale = clamped / pinch.startZoom;
      const wrapper = zoomWrapperRef.current;
      if (wrapper) {
        wrapper.style.transform = `scale(${visualScale})`;
      }
    };

    const commitPinch = () => {
      if (!pinch) return;
      const active = pinch;
      pinch = null;

      const wrapper = zoomWrapperRef.current;
      if (wrapper) {
        wrapper.style.transform = "";
        wrapper.style.transformOrigin = "";
        wrapper.style.willChange = "";
      }

      const committed = Number(active.targetZoom.toFixed(2));
      if (Math.abs(committed - active.startZoom) >= 0.02) {
        const ratio = committed / active.startZoom;
        const nextLeft = Math.max(
          0,
          (active.startScrollLeft + active.midX) * ratio - active.midX
        );
        const nextTop = Math.max(
          0,
          (active.startScrollTop + active.midY) * ratio - active.midY
        );
        setZoom(committed);
        window.requestAnimationFrame(() => {
          scrollRootEl.scrollLeft = nextLeft;
          scrollRootEl.scrollTop = nextTop;
        });
      }
      revealMobilePagePill();
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (pinch && e.touches.length < 2) {
        commitPinch();
      }
    };

    const onScroll = () => {
      revealMobilePagePill();
    };

    scrollRootEl.addEventListener("touchstart", onTouchStart, { passive: true });
    scrollRootEl.addEventListener("touchmove", onTouchMove, { passive: false });
    scrollRootEl.addEventListener("touchend", onTouchEnd, { passive: true });
    scrollRootEl.addEventListener("touchcancel", onTouchEnd, { passive: true });
    scrollRootEl.addEventListener("scroll", onScroll, { passive: true });

    return () => {
      scrollRootEl.removeEventListener("touchstart", onTouchStart);
      scrollRootEl.removeEventListener("touchmove", onTouchMove);
      scrollRootEl.removeEventListener("touchend", onTouchEnd);
      scrollRootEl.removeEventListener("touchcancel", onTouchEnd);
      scrollRootEl.removeEventListener("scroll", onScroll);
    };
  }, [scrollRootEl, revealMobilePagePill]);

  // Instant Viewport-Only Privacy Blur:
  // Blurs ONLY the PDF viewing pane synchronously (<2ms GPU compositor pass) on focus loss
  // (Windows PrtSc / Snipping Tool / external capture apps), tab switch, beforeprint,
  // or screenshot modifier/key press. Stays blurred until user returns focus or clicks back in.
  useEffect(() => {
    const clearHoldTimer = () => {
      if (shieldHoldTimerRef.current !== null) {
        window.clearTimeout(shieldHoldTimerRef.current);
        shieldHoldTimerRef.current = null;
      }
    };

    const engageShield = (holdMs?: number) => {
      applyShieldNow(true);
      if (holdMs && holdMs > 0) {
        clearHoldTimer();
        shieldHoldTimerRef.current = window.setTimeout(() => {
          shieldHoldTimerRef.current = null;
          if (document.hasFocus() && !document.hidden) {
            applyShieldNow(false);
          }
        }, holdMs);
      }
    };

    const handleWindowBlur = () => {
      engageShield();
    };

    const handleWindowFocus = () => {
      if (!document.hidden && shieldHoldTimerRef.current === null) {
        applyShieldNow(false);
      }
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        engageShield();
      } else if (document.hasFocus() && shieldHoldTimerRef.current === null) {
        applyShieldNow(false);
      }
    };

    const handleBeforePrint = () => {
      engageShield();
    };

    const handleAfterPrint = () => {
      if (document.hasFocus() && !document.hidden) {
        clearHoldTimer();
        applyShieldNow(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const key = e.key;
      const lowerKey = key.toLowerCase();
      const target = e.target as HTMLElement | null;
      const isTypingInInput = Boolean(
        target &&
          (target.tagName === "INPUT" ||
            target.tagName === "TEXTAREA" ||
            target.isContentEditable)
      );

      // Intercept Save / Print / PrintScreen / Win(Meta) / Cmd / Ctrl+Shift immediately
      if (
        key === "PrintScreen" ||
        e.code === "PrintScreen" ||
        key === "Meta" ||
        key === "OS" ||
        e.metaKey ||
        ((e.ctrlKey || e.metaKey) && ["s", "p"].includes(lowerKey)) ||
        (e.ctrlKey && e.shiftKey)
      ) {
        if (
          key === "PrintScreen" ||
          e.code === "PrintScreen" ||
          ((e.ctrlKey || e.metaKey) && ["s", "p"].includes(lowerKey))
        ) {
          e.preventDefault();
          e.stopPropagation();
        }
        engageShield(2200);
        return;
      }

      // Outside search inputs, pressing Shift (first key of Win+Shift+S / Cmd+Shift+4) also pre-blurs
      if (!isTypingInInput && (key === "Shift" || key === "Alt")) {
        engageShield(1800);
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (
        e.key === "PrintScreen" ||
        e.code === "PrintScreen" ||
        e.key === "Meta" ||
        e.key === "OS"
      ) {
        engageShield(2200);
      }
    };

    window.addEventListener("blur", handleWindowBlur);
    window.addEventListener("focus", handleWindowFocus);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("beforeprint", handleBeforePrint);
    window.addEventListener("afterprint", handleAfterPrint);
    window.addEventListener("keydown", handleKeyDown, { capture: true });
    window.addEventListener("keyup", handleKeyUp, { capture: true });

    return () => {
      clearHoldTimer();
      window.removeEventListener("blur", handleWindowBlur);
      window.removeEventListener("focus", handleWindowFocus);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("beforeprint", handleBeforePrint);
      window.removeEventListener("afterprint", handleAfterPrint);
      window.removeEventListener("keydown", handleKeyDown, { capture: true });
      window.removeEventListener("keyup", handleKeyUp, { capture: true });
    };
  }, [applyShieldNow]);

  // Load PDF document in-memory via PDF.js (never creates a downloadable blob URL)
  useEffect(() => {
    if (!pdfBytes || pdfBytes.byteLength === 0) {
      queueMicrotask(() => {
        setPdfDoc(null);
        setPagesMeta([]);
        setParseError(null);
        setCurrentPage(1);
      });
      return;
    }

    let cancelled = false;
    let loadingTask: PDFDocumentLoadingTask | null = null;

    const loadDocument = async () => {
      setIsParsing(true);
      setParseError(null);
      setCurrentPage(1);

      try {
        const pdfjsLib = await import("pdfjs-dist/legacy/build/pdf.mjs");
        if (pdfjsLib.GlobalWorkerOptions.workerSrc !== PDF_WORKER_URL) {
          pdfjsLib.GlobalWorkerOptions.workerSrc = PDF_WORKER_URL;
        }

        const clonedData = pdfBytes.slice();
        loadingTask = pdfjsLib.getDocument({
          data: clonedData,
          useSystemFonts: true,
        });

        const loadedDoc = await loadingTask.promise;
        if (cancelled) {
          await loadingTask.destroy().catch(() => {});
          return;
        }

        const numPages = loadedDoc.numPages;
        const firstPage = await loadedDoc.getPage(1);
        const firstVp = firstPage.getViewport({ scale: 1 });
        firstPage.cleanup();

        const metas: PageMeta[] = [];
        for (let i = 1; i <= numPages; i++) {
          if (i === 1) {
            metas.push({
              pageNumber: 1,
              width: firstVp.width,
              height: firstVp.height,
            });
          } else if (numPages <= 40) {
            const p = await loadedDoc.getPage(i);
            const vp = p.getViewport({ scale: 1 });
            p.cleanup();
            metas.push({
              pageNumber: i,
              width: vp.width,
              height: vp.height,
            });
          } else {
            metas.push({
              pageNumber: i,
              width: firstVp.width,
              height: firstVp.height,
            });
          }
        }

        if (cancelled) {
          await loadingTask.destroy().catch(() => {});
          return;
        }

        setPagesMeta(metas);
        setPdfDoc(loadedDoc);
        if (scrollContainerRef.current) {
          scrollContainerRef.current.scrollTop = 0;
        }
      } catch (err) {
        if (!cancelled) {
          console.error("[SecurePdfCanvasViewer] Failed to load PDF:", err);
          setParseError(
            "Unable to render this study PDF. Please retry or reload."
          );
          setPdfDoc(null);
          setPagesMeta([]);
        }
      } finally {
        if (!cancelled) {
          setIsParsing(false);
        }
      }
    };

    void loadDocument();

    return () => {
      cancelled = true;
      if (loadingTask) {
        void loadingTask.destroy().catch(() => {});
      }
    };
  }, [pdfBytes]);

  const totalPages = pagesMeta.length;

  const commitActivePage = useCallback(
    (nextPage: number) => {
      if (nextPage === currentPageRef.current) return;
      currentPageRef.current = nextPage;
      setCurrentPage(nextPage);
      onActivePageChange?.(nextPage);
    },
    [onActivePageChange]
  );

  // Deterministic rAF-throttled page tracker (glitch-free on phones even when
  // 2 short pages fit on screen or a single pinch-zoomed page exceeds viewport height)
  useEffect(() => {
    if (!scrollRootEl || totalPages <= 0) return;

    let rafId: number | null = null;

    const computeActivePage = () => {
      rafId = null;
      if (scrollRootEl.scrollTop <= 8) {
        commitActivePage(1);
        return;
      }
      if (
        scrollRootEl.scrollHeight > scrollRootEl.clientHeight + 16 &&
        scrollRootEl.scrollTop + scrollRootEl.clientHeight >=
          scrollRootEl.scrollHeight - 8
      ) {
        commitActivePage(totalPages);
        return;
      }

      const rootRect = scrollRootEl.getBoundingClientRect();
      const anchorY = rootRect.top + rootRect.height * 0.42;

      let bestPage = currentPageRef.current;
      let bestDistance = Number.POSITIVE_INFINITY;

      for (const [pageNumber, el] of pageRefsMap.current.entries()) {
        const r = el.getBoundingClientRect();
        if (r.top <= anchorY && r.bottom >= anchorY) {
          bestPage = pageNumber;
          bestDistance = 0;
          break;
        }
        const dist =
          anchorY < r.top ? r.top - anchorY : anchorY - r.bottom;
        if (dist < bestDistance) {
          bestDistance = dist;
          bestPage = pageNumber;
        }
      }

      commitActivePage(Math.max(1, Math.min(totalPages, bestPage)));
    };

    const scheduleUpdate = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(computeActivePage);
    };

    scheduleUpdate();
    scrollRootEl.addEventListener("scroll", scheduleUpdate, { passive: true });
    window.addEventListener("resize", scheduleUpdate, { passive: true });

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      scrollRootEl.removeEventListener("scroll", scheduleUpdate);
      window.removeEventListener("resize", scheduleUpdate);
    };
  }, [scrollRootEl, totalPages, zoom, sheetWidth, commitActivePage]);

  useEffect(() => {
    if (totalPages > 0) {
      currentPageRef.current = 1;
      queueMicrotask(() => revealMobilePagePill());
    }
  }, [totalPages, revealMobilePagePill]);

  const scrollToPage = useCallback(
    (targetPage: number, behavior: ScrollBehavior = "smooth") => {
      if (totalPages <= 0) return;
      const clamped = Math.max(1, Math.min(totalPages, targetPage));
      const el = pageRefsMap.current.get(clamped);
      if (el) {
        el.scrollIntoView({ behavior, block: "start" });
        commitActivePage(clamped);
        revealMobilePagePill();
      }
    },
    [totalPages, commitActivePage, revealMobilePagePill]
  );

  // Honor external topic page jumps (0ms instant navigation inside a combined Unit PDF)
  const lastHandledJumpSeqRef = useRef<number>(0);
  useEffect(() => {
    if (!jumpRequest || !pdfDoc || totalPages <= 0) return;
    if (jumpRequest.seq === lastHandledJumpSeqRef.current) return;
    lastHandledJumpSeqRef.current = jumpRequest.seq;

    const frame = window.requestAnimationFrame(() => {
      scrollToPage(jumpRequest.page, "smooth");
    });
    return () => window.cancelAnimationFrame(frame);
  }, [jumpRequest, pdfDoc, totalPages, scrollToPage]);

  const handleZoomIn = () =>
    setZoom((z) => Math.min(MAX_ZOOM, Number((z + ZOOM_STEP).toFixed(2))));
  const handleZoomOut = () =>
    setZoom((z) => Math.max(MIN_ZOOM, Number((z - ZOOM_STEP).toFixed(2))));
  const handleFitToWidth = () => setZoom(1);

  const displayError = error || parseError;
  const showLoader = isLoading || isParsing;

  const pillBtnClass =
    "pill-tip w-8 h-8 rounded-xl flex items-center justify-center text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100/90 dark:hover:bg-white/[0.08] active:scale-95 transition-all cursor-pointer disabled:opacity-35 disabled:pointer-events-none";

  return (
    <div
      onContextMenu={(e) => e.preventDefault()}
      className="relative flex-1 min-w-0 flex overflow-hidden bg-[#F4F5F7] dark:bg-[#0C1014] select-none print:hidden"
    >
      {/* Viewport-clipped GPU-promoted viewing pane — ONLY this pane blurs in <2ms on capture */}
      <div
        ref={handleScrollContainerRef}
        onPointerDown={dismissShieldNow}
        onMouseMove={() => {
          if (
            isShieldedRef.current &&
            document.hasFocus() &&
            !document.hidden &&
            shieldHoldTimerRef.current === null
          ) {
            applyShieldNow(false);
          }
        }}
        style={{
          WebkitOverflowScrolling: "touch",
          willChange: "filter",
          contain: "paint",
        }}
        className="relative flex-1 min-w-0 overflow-y-auto overflow-x-auto px-3 sm:px-10 py-5 sm:py-8"
      >
        {/* Optional locked lecture video surface (only rendered when topic has a video) */}
        {topSlot}

        {/* Center Narrow Frameless Document Stream */}
        {showLoader ? (
          <div className="max-w-[660px] w-full mx-auto min-h-[72vh] flex flex-col items-center justify-center gap-3 text-slate-400">
            <Loader2 className="h-6 w-6 animate-spin text-brand-600 dark:text-[#A5B4FC]" />
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Fetching resources...
            </p>
          </div>
        ) : displayError ? (
          <div className="max-w-[660px] w-full mx-auto min-h-[72vh] flex flex-col items-center justify-center gap-3 px-6 text-center">
            <div className="w-10 h-10 rounded-full bg-white dark:bg-[#161C26] shadow-xs ring-1 ring-slate-900/[0.06] dark:ring-white/10 flex items-center justify-center text-rose-500 dark:text-rose-400">
              <AlertCircle className="h-5 w-5" />
            </div>
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-200 max-w-sm">
              {displayError}
            </p>
            {onReload && (
              <button
                type="button"
                onClick={onReload}
                className="mt-1 px-4 py-1.5 rounded-full bg-[#5B4DFF] hover:bg-[#4636E3] text-white text-xs font-medium transition-colors cursor-pointer"
              >
                Try again
              </button>
            )}
          </div>
        ) : pdfDoc && pagesMeta.length > 0 ? (
          <div className="relative w-full pb-12">
            <div
              ref={zoomWrapperRef}
              style={{
                width: `${Math.max(240, Math.round(sheetWidth * zoom))}px`,
              }}
              className="mx-auto space-y-5 sm:space-y-6"
            >
              {pagesMeta.map((meta) => (
                <LazyPdfSheet
                  key={meta.pageNumber}
                  pdfDoc={pdfDoc}
                  meta={meta}
                  sheetWidth={sheetWidth}
                  zoom={zoom}
                  watermarkText={studentWatermark}
                  scrollRoot={scrollRootEl}
                  pdfTint={pdfTint}
                  registerPageRef={registerPageRef}
                />
              ))}
            </div>
          </div>
        ) : (
          <div className="max-w-[660px] w-full mx-auto min-h-[72vh] flex items-center justify-center text-xs font-medium text-slate-400">
            Select a topic to start reading.
          </div>
        )}
      </div>

      {/* Mobile Auto-Hiding Bottom-Right Page Indicator (hides after 5s of static screen) */}
      {pdfDoc && totalPages > 0 && (
        <div
          aria-live="polite"
          aria-label={`Page ${currentPage} of ${totalPages}`}
          className={`md:hidden pointer-events-none fixed right-3.5 bottom-[max(1rem,env(safe-area-inset-bottom))] z-30 rounded-full bg-slate-900/75 backdrop-blur-md px-2.5 py-1 font-mono text-[11px] font-medium text-white/95 tabular-nums shadow-[0_4px_14px_rgba(15,23,42,0.18)] ring-1 ring-white/10 transition-opacity duration-300 ${
            mobilePagePillVisible ? "opacity-100" : "opacity-0"
          }`}
        >
          {currentPage} / {totalPages}
        </div>
      )}

      {/* Right Vertical Floating Control Pill — Desktop/Tablet only (stays crisp outside the blurred viewing pane) */}
      <aside
        aria-label="Reader controls"
        className="hidden md:flex fixed right-3 sm:right-6 top-1/2 -translate-y-1/2 z-30 flex-col items-center gap-1 p-1.5 rounded-2xl bg-white/95 dark:bg-[#11151C]/95 backdrop-blur-md border border-slate-200/80 dark:border-white/10 shadow-[0_8px_28px_-6px_rgba(15,23,42,0.10),0_2px_6px_rgba(15,23,42,0.04)] dark:shadow-[0_12px_32px_-8px_rgba(0,0,0,0.65)]"
      >
        {/* 1. Reader Actions */}
        <button
          type="button"
          onClick={onReload}
          disabled={!onReload || showLoader}
          aria-label="Reload PDF"
          data-tip="Reload PDF"
          className={pillBtnClass}
        >
          <RotateCw
            className={`h-4 w-4 ${showLoader ? "animate-spin text-brand-600 dark:text-[#A5B4FC]" : ""}`}
          />
        </button>

        <button
          type="button"
          onClick={onToggleBookmark}
          aria-label={isBookmarked ? "Remove bookmark" : "Bookmark topic"}
          data-tip={isBookmarked ? "Bookmarked" : "Bookmark topic"}
          className={`${pillBtnClass} ${
            isBookmarked
              ? "text-amber-500 dark:text-amber-400 hover:text-amber-600 bg-amber-50/70 dark:bg-amber-500/15"
              : ""
          }`}
        >
          <Bookmark
            className={`h-4 w-4 ${isBookmarked ? "fill-amber-500 dark:fill-amber-400" : ""}`}
          />
        </button>

        {showFocusButton && (
          <button
            type="button"
            onClick={onToggleFocusMode}
            aria-label={isFocusMode ? "Exit focus mode" : "Focus mode"}
            data-tip={isFocusMode ? "Exit focus mode" : "Focus mode"}
            className={`${pillBtnClass} ${
              isFocusMode
                ? "text-brand-600 dark:text-[#A5B4FC] bg-indigo-50/80 dark:bg-[#5B4DFF]/20"
                : ""
            }`}
          >
            {isFocusMode ? (
              <Minimize2 className="h-4 w-4" />
            ) : (
              <Maximize2 className="h-4 w-4" />
            )}
          </button>
        )}

        {/* Hairline Divider */}
        <div className="w-5 h-px bg-slate-200/85 dark:bg-white/10 my-0.5" />

        {/* 2. Pagination */}
        <button
          type="button"
          onClick={() => scrollToPage(currentPage - 1)}
          disabled={!pdfDoc || currentPage <= 1}
          aria-label="Previous page"
          data-tip="Previous page"
          className={pillBtnClass}
        >
          <ChevronUp className="h-4 w-4" />
        </button>

        <div
          aria-label={`Page ${totalPages > 0 ? currentPage : 0} of ${totalPages}`}
          className="flex flex-col items-center justify-center py-0.5 font-mono text-[10px] leading-none tabular-nums select-none"
        >
          <span className="font-semibold text-slate-800 dark:text-slate-100">
            {totalPages > 0 ? currentPage : "–"}
          </span>
          <span className="w-3 h-px bg-slate-200 dark:bg-white/12 my-1" />
          <span className="text-slate-400 dark:text-slate-500">
            {totalPages > 0 ? totalPages : "–"}
          </span>
        </div>

        <button
          type="button"
          onClick={() => scrollToPage(currentPage + 1)}
          disabled={!pdfDoc || currentPage >= totalPages}
          aria-label="Next page"
          data-tip="Next page"
          className={pillBtnClass}
        >
          <ChevronDown className="h-4 w-4" />
        </button>

        {/* Hairline Divider */}
        <div className="w-5 h-px bg-slate-200/85 dark:bg-white/10 my-0.5" />

        {/* 3. Zoom Controls */}
        <button
          type="button"
          onClick={handleZoomIn}
          disabled={!pdfDoc || zoom >= MAX_ZOOM}
          aria-label="Zoom in"
          data-tip="Zoom in"
          className={pillBtnClass}
        >
          <ZoomIn className="h-4 w-4" />
        </button>

        <span className="font-mono text-[10px] font-medium text-slate-500 dark:text-slate-300 tabular-nums py-0.5 select-none">
          {Math.round(zoom * 100)}%
        </span>

        <button
          type="button"
          onClick={handleZoomOut}
          disabled={!pdfDoc || zoom <= MIN_ZOOM}
          aria-label="Zoom out"
          data-tip="Zoom out"
          className={pillBtnClass}
        >
          <ZoomOut className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={handleFitToWidth}
          disabled={!pdfDoc || zoom === 1}
          aria-label="Fit to width"
          data-tip="Fit to width"
          className={pillBtnClass}
        >
          <Scan className="h-4 w-4" />
        </button>
      </aside>
    </div>
  );
}
