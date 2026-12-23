"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import {
  LayoutDashboard,
  BookOpen,
  FileText,
  Video,
  History,
  FileQuestion,
  Settings,
  Menu,
  X,
} from "lucide-react";
import { Logo } from "@/components/brand/Logo";
import { useAppTheme } from "@/components/theme/AppThemeProvider";

type FloatingNavMenuProps = {
  subjectId?: string;
};

type DockSide = "left" | "right";

type SavedNavPosition = {
  side: DockSide;
  yPercent: number;
};

export const QUICK_ACCESS_STORAGE_KEY = "qoncepto_quick_access_enabled";
export const QUICK_ACCESS_CHANGE_EVENT = "qoncepto:quick-access-change";

export function readQuickAccessEnabled(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return window.localStorage.getItem(QUICK_ACCESS_STORAGE_KEY) !== "false";
  } catch {
    return true;
  }
}

const STORAGE_KEY = "qoncepto_floating_nav_pos";
const DRAG_THRESHOLD_PX = 8;
const MIN_Y_PERCENT = 14;
const MAX_Y_PERCENT = 86;
const NOTES_READER_RE =
  /^\/app\/subjects\/[^/]+\/(?:notes\/[^/]+|short-notes\/[^/]+|ppts\/[^/]+\/[^/]+|pyqs\/[^/]+)$/;
const QUICK_ACCESS_GLASS_BG =
  "linear-gradient(160deg, rgba(255, 255, 255, 0.93) 0%, rgba(248, 250, 252, 0.87) 52%, rgba(255, 255, 255, 0.91) 100%)";

function isDocumentFullscreen(): boolean {
  if (typeof document === "undefined") return false;
  const doc = document as Document & {
    webkitFullscreenElement?: Element | null;
  };
  return Boolean(document.fullscreenElement || doc.webkitFullscreenElement);
}

function clampYPercent(value: number): number {
  return Math.max(MIN_Y_PERCENT, Math.min(MAX_Y_PERCENT, value));
}

function readSavedPosition(): SavedNavPosition | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedNavPosition>;
    if (
      (parsed.side === "left" || parsed.side === "right") &&
      typeof parsed.yPercent === "number" &&
      Number.isFinite(parsed.yPercent)
    ) {
      return {
        side: parsed.side,
        yPercent: clampYPercent(parsed.yPercent),
      };
    }
  } catch {
    // Ignore storage errors
  }
  return null;
}

export function FloatingNavMenu({ subjectId: propSubjectId }: FloatingNavMenuProps = {}) {
  const { resolvedTheme } = useAppTheme();
  const [isEnabled, setIsEnabled] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [dockSide, setDockSide] = useState<DockSide>("left");
  const [yPercent, setYPercent] = useState<number>(50);

  // Active mid-air drag coordinates (null when docked on left/right edge)
  const [dragCoords, setDragCoords] = useState<{ x: number; y: number } | null>(
    null
  );

  const pointerStateRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    moved: boolean;
    swipedOpen: boolean;
  } | null>(null);
  const suppressNextClickRef = useRef(false);

  const pathname = usePathname() || "";
  const subjectId =
    propSubjectId ?? pathname.match(/^\/app\/subjects\/([^/]+)/)?.[1] ?? null;
  const isNotesReaderRoute = NOTES_READER_RE.test(pathname);
  const isDashboardRoute = pathname === "/app/dashboard";
  const isNotesRoute =
    subjectId !== null &&
    pathname.startsWith(`/app/subjects/${subjectId}/notes`);
  const isVideosRoute =
    subjectId !== null &&
    pathname.startsWith(`/app/subjects/${subjectId}/videos`);
  const isOverviewRoute =
    subjectId !== null && !isNotesRoute && !isVideosRoute;

  // Auto-close Quick Access popup & backdrop scrim on any route navigation
  useEffect(() => {
    queueMicrotask(() => setIsOpen(false));
  }, [pathname]);

  // Hydrate saved position & visibility preference after mount (prevents SSR mismatch)
  useEffect(() => {
    const syncPreference = () => {
      const enabled = readQuickAccessEnabled();
      setIsEnabled(enabled);
      if (!enabled) setIsOpen(false);
    };

    const saved = readSavedPosition();
    queueMicrotask(() => {
      if (saved) {
        setDockSide(saved.side);
        setYPercent(saved.yPercent);
      }
      syncPreference();
    });

    const handleStorage = (e: StorageEvent) => {
      if (e.key === QUICK_ACCESS_STORAGE_KEY) syncPreference();
    };

    window.addEventListener(QUICK_ACCESS_CHANGE_EVENT, syncPreference);
    window.addEventListener("storage", handleStorage);
    return () => {
      window.removeEventListener(QUICK_ACCESS_CHANGE_EVENT, syncPreference);
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

  // Hide sidebar whenever video player enters fullscreen (desktop & mobile, including iOS webkit)
  useEffect(() => {
    const syncFullscreen = () => {
      const active = isDocumentFullscreen();
      setIsFullscreen(active);
      if (active) setIsOpen(false);
    };
    const onWebkitBegin = () => {
      setIsFullscreen(true);
      setIsOpen(false);
    };
    const onWebkitEnd = () => {
      setIsFullscreen(isDocumentFullscreen());
    };

    queueMicrotask(syncFullscreen);
    document.addEventListener("fullscreenchange", syncFullscreen);
    document.addEventListener("webkitfullscreenchange", syncFullscreen);
    document.addEventListener("webkitbeginfullscreen", onWebkitBegin, true);
    document.addEventListener("webkitendfullscreen", onWebkitEnd, true);
    return () => {
      document.removeEventListener("fullscreenchange", syncFullscreen);
      document.removeEventListener("webkitfullscreenchange", syncFullscreen);
      document.removeEventListener("webkitbeginfullscreen", onWebkitBegin, true);
      document.removeEventListener("webkitendfullscreen", onWebkitEnd, true);
    };
  }, []);

  // Close on Escape key
  useEffect(() => {
    if (!isOpen) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setIsOpen(false);
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen]);

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    // Only initiate drag/swipe with primary mouse button or touch/pen
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointerStateRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      moved: false,
      swipedOpen: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const state = pointerStateRef.current;
    if (!state || state.pointerId !== e.pointerId || state.swipedOpen) return;

    const dx = e.clientX - state.startX;
    const dy = e.clientY - state.startY;
    const isPhoneViewport = window.innerWidth < 640;

    // Phone sleek edge-bar: inward swipe immediately reveals the floating menu
    if (isPhoneViewport && !state.moved) {
      const inwardDx = dockSide === "left" ? dx : -dx;
      if (inwardDx >= 16 && Math.abs(dx) >= Math.abs(dy)) {
        state.swipedOpen = true;
        suppressNextClickRef.current = true;
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
        setIsOpen(true);
        return;
      }
      // Require a slightly clearer vertical intent before dragging the phone bar
      if (Math.hypot(dx, dy) < 14) return;
    } else if (!state.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) {
      return;
    }

    if (!state.moved) {
      state.moved = true;
      suppressNextClickRef.current = true;
      setIsOpen(false);
    }

    const tabWidth = e.currentTarget.offsetWidth || 28;
    const tabHeight = e.currentTarget.offsetHeight || 72;
    const clampedX = Math.max(
      0,
      Math.min(window.innerWidth - tabWidth, e.clientX - tabWidth / 2)
    );
    const clampedY = Math.max(
      tabHeight / 2 + 12,
      Math.min(window.innerHeight - tabHeight / 2 - 12, e.clientY)
    );

    setDragCoords({ x: clampedX, y: clampedY });
  };

  const finishDrag = (e: React.PointerEvent<HTMLButtonElement>) => {
    const state = pointerStateRef.current;
    if (!state || state.pointerId !== e.pointerId) return;

    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    if (state.moved) {
      const nextSide: DockSide =
        e.clientX >= window.innerWidth / 2 ? "right" : "left";
      const nextYPercent = clampYPercent(
        (e.clientY / Math.max(1, window.innerHeight)) * 100
      );

      setDockSide(nextSide);
      setYPercent(nextYPercent);
      setDragCoords(null);

      try {
        window.localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({ side: nextSide, yPercent: nextYPercent })
        );
      } catch {
        // Ignore storage restrictions
      }
    }

    pointerStateRef.current = null;
  };

  const handleButtonClick = () => {
    if (suppressNextClickRef.current) {
      suppressNextClickRef.current = false;
      return;
    }
    setIsOpen((prev) => !prev);
  };

  if (!isEnabled || isFullscreen) return null;

  const handleNavClick = (
    href: string,
    e: React.MouseEvent<HTMLAnchorElement>
  ) => {
    setIsOpen(false);
    if (
      isDashboardRoute &&
      window.location.pathname === "/app/dashboard" &&
      href.startsWith("/app/dashboard") &&
      !e.metaKey &&
      !e.ctrlKey &&
      !e.shiftKey &&
      !e.altKey &&
      e.button === 0
    ) {
      e.preventDefault();
      window.history.pushState(null, "", href);
    }
  };

  const isDragging = dragCoords !== null;
  const isRightDocked = dockSide === "right";
  const hideOnPhoneNotesClass = isNotesReaderRoute ? "hidden md:flex" : "flex";
  const hideScrimOnPhoneNotesClass = isNotesReaderRoute
    ? "hidden md:block"
    : "";

  const containerStyle: React.CSSProperties = isDragging
    ? {
        left: `${dragCoords.x}px`,
        top: `${dragCoords.y}px`,
        transform: "translateY(-50%)",
      }
    : {
        top: `${yPercent}%`,
        transform: "translateY(-50%)",
      };

  const dockedEdgePositionClass = isDragging
    ? ""
    : isRightDocked
      ? "right-0"
      : "left-0";

  const edgeTabShapeClass = isDragging
    ? "sm:rounded-2xl sm:border sm:scale-105 sm:shadow-[0_14px_32px_-4px_rgba(24,24,41,0.24)] cursor-grabbing"
    : isRightDocked
      ? "sm:rounded-l-2xl sm:border sm:border-r-0 sm:shadow-[0_8px_24px_-4px_rgba(24,24,41,0.12)] cursor-grab active:cursor-grabbing"
      : "sm:rounded-r-2xl sm:border sm:border-l-0 sm:shadow-[0_8px_24px_-4px_rgba(24,24,41,0.12)] cursor-grab active:cursor-grabbing";

  const popupStyle: React.CSSProperties = {
    top: `clamp(16px, calc(${yPercent}vh - 160px), calc(100dvh - 340px))`,
    ...(resolvedTheme === "light" ? { background: QUICK_ACCESS_GLASS_BG } : {}),
  };

  const notesHref = subjectId
    ? `/app/subjects/${subjectId}/notes`
    : "/app/dashboard?tab=notes";
  const videosHref = subjectId
    ? `/app/subjects/${subjectId}/videos`
    : "/app/dashboard?tab=videos";

  return (
    <>
      {/* Phone: Sleek Edge Swipe Bar | Desktop/Tablet (sm+): Docked Edge Tab */}
      <div
        style={containerStyle}
        className={`fixed z-50 ${dockedEdgePositionClass} ${hideOnPhoneNotesClass} items-center ${
          isDragging ? "" : "transition-[top,left,right,opacity] duration-200 ease-out"
        } ${
          isOpen
            ? "opacity-0 pointer-events-none sm:opacity-100 sm:pointer-events-auto"
            : ""
        }`}
      >
        <button
          onClick={handleButtonClick}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishDrag}
          onPointerCancel={finishDrag}
          type="button"
          aria-label={
            isOpen
              ? "Close quick navigation"
              : "Swipe or tap to open quick navigation"
          }
          aria-expanded={isOpen}
          title={
            isOpen
              ? "Close Navigation · Drag to move"
              : "Swipe or tap to open · Drag vertically to move"
          }
          className={`group flex flex-col justify-center w-6 h-20 ${
            isRightDocked ? "items-end pr-[3px]" : "items-start pl-[3px]"
          } sm:items-center sm:px-0 sm:h-auto sm:w-9 sm:py-3 bg-transparent sm:bg-white/92 dark:sm:bg-[#161C26]/92 sm:backdrop-blur-xl sm:border-slate-200/90 sm:dark:border-white/15 text-slate-800 dark:text-slate-100 hover:text-indigo-600 dark:hover:text-[#A5B4FC] sm:hover:bg-white sm:dark:hover:bg-[#1D2533] transition-[background-color,color,box-shadow,transform] select-none touch-none focus:outline-none sm:focus:ring-2 sm:focus:ring-[#5B4DFF]/25 ${edgeTabShapeClass}`}
        >
          {/* Phone-only sleek edge swipe bar */}
          <span
            aria-hidden="true"
            className={`sm:hidden block w-[4.5px] h-[54px] rounded-full transition-all duration-200 pointer-events-none ${
              isDragging
                ? "bg-[#5B4DFF] scale-y-110 shadow-[0_0_12px_rgba(91,77,255,0.45)]"
                : "bg-slate-500/45 dark:bg-slate-300/40 ring-1 ring-white/45 dark:ring-black/25 shadow-[0_2px_8px_rgba(15,23,42,0.16)] group-active:bg-[#5B4DFF] group-active:scale-y-110"
            }`}
          />

          {/* Desktop/Tablet (sm+) edge tab icon + label */}
          {isOpen ? (
            <X className="hidden sm:block h-4 w-4 text-slate-700 dark:text-slate-200 group-hover:text-indigo-600 dark:group-hover:text-[#A5B4FC] transition-transform pointer-events-none" />
          ) : (
            <Menu className="hidden sm:block h-4 w-4 text-slate-700 dark:text-slate-200 group-hover:text-indigo-600 dark:group-hover:text-[#A5B4FC] transition-transform pointer-events-none" />
          )}
          <span className="hidden sm:block text-[9px] uppercase tracking-widest text-slate-500 dark:text-slate-400 mt-1.5 font-bold [writing-mode:vertical-rl] rotate-180 group-hover:text-indigo-600 dark:group-hover:text-[#A5B4FC] transition-colors pointer-events-none">
            Menu
          </span>
        </button>
      </div>

      {/* Sibling Scrim + Top-Level Fixed Liquid Glass Popup */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            key="quick-access-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14 }}
            onClick={() => setIsOpen(false)}
            aria-hidden="true"
            className={`fixed inset-0 z-40 bg-slate-950/15 dark:bg-black/45 backdrop-blur-[2px] ${hideScrimOnPhoneNotesClass}`}
          />
        )}

        {isOpen && (
          <motion.div
            key="quick-access-menu"
            role="dialog"
            aria-label="Quick access navigation"
            style={popupStyle}
            initial={{ opacity: 0, scale: 0.94, x: isRightDocked ? 12 : -12 }}
            animate={{ opacity: 1, scale: 1, x: 0 }}
            exit={{ opacity: 0, scale: 0.95, x: isRightDocked ? 10 : -10 }}
            transition={{
              type: "spring",
              stiffness: 440,
              damping: 30,
              mass: 0.75,
            }}
            className={`qoncepto-liquid-glass fixed z-50 ${hideOnPhoneNotesClass} ${
              isRightDocked
                ? "right-3 sm:right-11 origin-right"
                : "left-3 sm:left-11 origin-left"
            } w-[206px] sm:w-64 overflow-hidden rounded-[18px] sm:rounded-[22px] p-2.5 sm:p-3.5 text-[#171B2A] dark:text-slate-100 flex-col gap-1.5 sm:gap-2.5`}
          >
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent via-white dark:via-white/25 to-transparent"
            />

            {/* Branding */}
            <div className="px-1.5 sm:px-2 pb-2 sm:pb-2.5 border-b border-slate-900/[0.08] dark:border-white/[0.08]">
              <span className="sm:hidden">
                <Logo size="xs" />
              </span>
              <span className="hidden sm:inline-flex">
                <Logo size="sm" />
              </span>
            </div>

            {/* Compact Nav Items */}
            <nav className="flex flex-col gap-0.5 sm:gap-1 text-[12px]">
              <Link
                href="/app/dashboard"
                onClick={(e) => handleNavClick("/app/dashboard", e)}
                className={`flex items-center justify-between px-2.5 py-1.5 sm:px-3 sm:py-2 rounded-[10px] sm:rounded-xl transition-colors ${
                  isDashboardRoute
                    ? "bg-indigo-50/90 dark:bg-[#5B4DFF]/20 text-indigo-950 dark:text-indigo-200 font-bold border border-indigo-200/75 dark:border-[#5B4DFF]/40 shadow-xs"
                    : "text-[#171B2A] dark:text-slate-100 hover:bg-white/75 dark:hover:bg-white/[0.08] hover:text-slate-950 dark:hover:text-white font-semibold"
                }`}
              >
                <div className="flex items-center gap-2 sm:gap-2.5">
                  <LayoutDashboard
                    className={`h-3.5 w-3.5 sm:h-4 sm:w-4 ${isDashboardRoute ? "text-[#5B4DFF] dark:text-[#A5B4FC]" : "text-slate-700 dark:text-slate-300"}`}
                  />
                  <span>Dashboard</span>
                </div>
                {isDashboardRoute && (
                  <span className="h-1.5 w-1.5 rounded-full bg-[#5B4DFF] dark:bg-[#A5B4FC]" />
                )}
              </Link>

              {subjectId && (
                <Link
                  href={`/app/subjects/${subjectId}`}
                  onClick={() => setIsOpen(false)}
                  className={`flex items-center justify-between px-2.5 py-1.5 sm:px-3 sm:py-2 rounded-[10px] sm:rounded-xl transition-colors ${
                    isOverviewRoute
                      ? "bg-amber-50/90 dark:bg-amber-500/18 text-amber-950 dark:text-amber-200 font-bold border border-amber-200/75 dark:border-amber-400/35 shadow-xs"
                      : "text-[#171B2A] dark:text-slate-100 hover:bg-white/75 dark:hover:bg-white/[0.08] hover:text-slate-950 dark:hover:text-white font-semibold"
                  }`}
                >
                  <div className="flex items-center gap-2 sm:gap-2.5">
                    <BookOpen
                      className={`h-3.5 w-3.5 sm:h-4 sm:w-4 ${isOverviewRoute ? "text-amber-700 dark:text-amber-300" : "text-slate-700 dark:text-slate-300"}`}
                    />
                    <span>Subject Overview</span>
                  </div>
                  {isOverviewRoute && (
                    <span className="h-1.5 w-1.5 rounded-full bg-amber-600 dark:bg-amber-400" />
                  )}
                </Link>
              )}

              <Link
                href={notesHref}
                onClick={(e) => handleNavClick(notesHref, e)}
                className={`flex items-center justify-between px-2.5 py-1.5 sm:px-3 sm:py-2 rounded-[10px] sm:rounded-xl transition-colors ${
                  isNotesRoute
                    ? "bg-amber-50/90 dark:bg-amber-500/18 text-amber-950 dark:text-amber-200 font-bold border border-amber-200/75 dark:border-amber-400/35 shadow-xs"
                    : "text-[#171B2A] dark:text-slate-100 hover:bg-white/75 dark:hover:bg-white/[0.08] hover:text-slate-950 dark:hover:text-white font-semibold"
                }`}
              >
                <div className="flex items-center gap-2 sm:gap-2.5">
                  <FileText
                    className={`h-3.5 w-3.5 sm:h-4 sm:w-4 ${isNotesRoute ? "text-amber-700 dark:text-amber-300" : "text-slate-700 dark:text-slate-300"}`}
                  />
                  <span>Notes &amp; Units</span>
                </div>
                {isNotesRoute && (
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-600 dark:bg-amber-400" />
                )}
              </Link>

              <Link
                href={videosHref}
                onClick={(e) => handleNavClick(videosHref, e)}
                className={`flex items-center justify-between px-2.5 py-1.5 sm:px-3 sm:py-2 rounded-[10px] sm:rounded-xl transition-colors ${
                  isVideosRoute
                    ? "bg-violet-50/90 dark:bg-violet-500/20 text-violet-950 dark:text-violet-200 font-bold border border-violet-200/75 dark:border-violet-400/35 shadow-xs"
                    : "text-[#171B2A] dark:text-slate-100 hover:bg-white/75 dark:hover:bg-white/[0.08] hover:text-slate-950 dark:hover:text-white font-semibold"
                }`}
              >
                <div className="flex items-center gap-2 sm:gap-2.5">
                  <Video
                    className={`h-3.5 w-3.5 sm:h-4 sm:w-4 ${isVideosRoute ? "text-violet-700 dark:text-violet-300" : "text-slate-700 dark:text-slate-300"}`}
                  />
                  <span>Video Lectures</span>
                </div>
                {isVideosRoute && (
                  <span className="h-1.5 w-1.5 rounded-full bg-violet-600 dark:bg-violet-400" />
                )}
              </Link>

              <Link
                href={
                  subjectId
                    ? `/app/subjects/${subjectId}/pyqs`
                    : "/app/dashboard?tab=pyqs"
                }
                onClick={(e) =>
                  handleNavClick(
                    subjectId
                      ? `/app/subjects/${subjectId}/pyqs`
                      : "/app/dashboard?tab=pyqs",
                    e
                  )
                }
                className="flex items-center gap-2 sm:gap-2.5 px-2.5 py-1.5 sm:px-3 sm:py-2 rounded-[10px] sm:rounded-xl text-[#171B2A] dark:text-slate-100 hover:bg-white/75 dark:hover:bg-white/[0.08] hover:text-slate-950 dark:hover:text-white font-semibold transition-colors"
              >
                <History className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-slate-700 dark:text-slate-300" />
                <span>Previous Year Qs</span>
              </Link>

              <Link
                href="/app/dashboard?tab=tests"
                onClick={(e) => handleNavClick("/app/dashboard?tab=tests", e)}
                className="flex items-center gap-2 sm:gap-2.5 px-2.5 py-1.5 sm:px-3 sm:py-2 rounded-[10px] sm:rounded-xl text-[#171B2A] dark:text-slate-100 hover:bg-white/75 dark:hover:bg-white/[0.08] hover:text-slate-950 dark:hover:text-white font-semibold transition-colors"
              >
                <FileQuestion className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-slate-700 dark:text-slate-300" />
                <span>Mock Tests</span>
              </Link>

              <div className="my-1 border-t border-slate-900/[0.08] dark:border-white/[0.08]" />

              <Link
                href="/app/dashboard?tab=settings"
                onClick={(e) =>
                  handleNavClick("/app/dashboard?tab=settings", e)
                }
                className="flex items-center gap-2 sm:gap-2.5 px-2.5 py-1.5 sm:px-3 sm:py-2 rounded-[10px] sm:rounded-xl text-slate-800 dark:text-slate-200 hover:bg-white/75 dark:hover:bg-white/[0.08] hover:text-slate-950 dark:hover:text-white font-semibold transition-colors"
              >
                <Settings className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-slate-700 dark:text-slate-300" />
                <span>Settings</span>
              </Link>
            </nav>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
