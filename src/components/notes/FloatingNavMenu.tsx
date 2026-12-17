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
const DRAG_THRESHOLD_PX = 5;
const MIN_Y_PERCENT = 12;
const MAX_Y_PERCENT = 88;
const NOTES_READER_RE = /^\/app\/subjects\/[^/]+\/notes\/[^/]+/;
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
    // Only initiate drag with primary mouse button or touch/pen
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointerStateRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const state = pointerStateRef.current;
    if (!state || state.pointerId !== e.pointerId) return;

    const dx = e.clientX - state.startX;
    const dy = e.clientY - state.startY;
    if (!state.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) {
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
        ...(isRightDocked ? { right: 0 } : { left: 0 }),
      };

  const edgeTabShapeClass = isDragging
    ? "rounded-xl sm:rounded-2xl border scale-105 shadow-[0_14px_32px_-4px_rgba(24,24,41,0.22)] cursor-grabbing"
    : isRightDocked
      ? "rounded-l-xl sm:rounded-l-2xl border border-r-0 shadow-[0_8px_24px_-4px_rgba(24,24,41,0.12)] cursor-grab active:cursor-grabbing"
      : "rounded-r-xl sm:rounded-r-2xl border border-l-0 shadow-[0_8px_24px_-4px_rgba(24,24,41,0.12)] cursor-grab active:cursor-grabbing";

  const popupStyle: React.CSSProperties = {
    top: `clamp(16px, calc(${yPercent}vh - 172px), calc(100dvh - 368px))`,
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
      {/* Draggable Edge Switch Button (hidden on phone notes reader & all fullscreen video) */}
      <div
        style={containerStyle}
        className={`fixed z-50 ${hideOnPhoneNotesClass} items-center ${
          isDragging ? "" : "transition-[top] duration-200 ease-out"
        }`}
      >
        <button
          onClick={handleButtonClick}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishDrag}
          onPointerCancel={finishDrag}
          type="button"
          title={
            isOpen
              ? "Close Navigation · Drag to move"
              : "Open Navigation · Drag to move to left or right edge"
          }
          className={`group flex flex-col items-center justify-center w-6 py-2 sm:w-9 sm:py-3 bg-white/92 dark:bg-[#161C26]/92 backdrop-blur-xl border-slate-200/90 dark:border-white/12 text-slate-800 dark:text-slate-200 hover:text-indigo-600 dark:hover:text-[#A5B4FC] hover:bg-white dark:hover:bg-[#1D2533] transition-[background-color,color,box-shadow,transform] select-none touch-none focus:outline-none focus:ring-2 focus:ring-indigo-500/20 ${edgeTabShapeClass}`}
        >
          {isOpen ? (
            <X className="h-3 w-3 sm:h-4 sm:w-4 text-slate-700 dark:text-slate-200 group-hover:text-indigo-600 dark:group-hover:text-[#A5B4FC] transition-transform pointer-events-none" />
          ) : (
            <Menu className="h-3 w-3 sm:h-4 sm:w-4 text-slate-700 dark:text-slate-200 group-hover:text-indigo-600 dark:group-hover:text-[#A5B4FC] transition-transform pointer-events-none" />
          )}
          <span className="text-[7.5px] sm:text-[9px] uppercase tracking-widest text-slate-500 dark:text-slate-400 mt-1 sm:mt-1.5 font-bold [writing-mode:vertical-rl] rotate-180 group-hover:text-indigo-600 dark:group-hover:text-[#A5B4FC] transition-colors pointer-events-none">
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
            initial={{ opacity: 0, scale: 0.94, x: isRightDocked ? 10 : -10 }}
            animate={{ opacity: 1, scale: 1, x: 0 }}
            exit={{ opacity: 0, scale: 0.95, x: isRightDocked ? 8 : -8 }}
            transition={{
              type: "spring",
              stiffness: 440,
              damping: 30,
              mass: 0.75,
            }}
            className={`qoncepto-liquid-glass fixed z-50 ${hideOnPhoneNotesClass} ${
              isRightDocked
                ? "right-8 sm:right-11 origin-right"
                : "left-8 sm:left-11 origin-left"
            } w-64 overflow-hidden rounded-[22px] p-3.5 text-[#171B2A] dark:text-slate-100 flex-col gap-2.5`}
          >
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent via-white dark:via-white/25 to-transparent"
            />

            {/* Branding */}
            <div className="px-2 pb-2.5 border-b border-slate-900/[0.08] dark:border-white/[0.08]">
              <Logo size="sm" subtitle="Ed-Tech Portal" />
            </div>

            {/* Compact Nav Items */}
            <nav className="flex flex-col gap-1 text-xs">
              <Link
                href="/app/dashboard"
                onClick={(e) => handleNavClick("/app/dashboard", e)}
                className={`flex items-center justify-between px-3 py-2 rounded-xl transition-colors ${
                  isDashboardRoute
                    ? "bg-indigo-50/90 dark:bg-[#5B4DFF]/20 text-indigo-950 dark:text-indigo-200 font-bold border border-indigo-200/75 dark:border-[#5B4DFF]/40 shadow-xs"
                    : "text-[#171B2A] dark:text-slate-100 hover:bg-white/75 dark:hover:bg-white/[0.08] hover:text-slate-950 dark:hover:text-white font-semibold"
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <LayoutDashboard
                    className={`h-4 w-4 ${isDashboardRoute ? "text-[#5B4DFF] dark:text-[#A5B4FC]" : "text-slate-700 dark:text-slate-300"}`}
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
                  className={`flex items-center justify-between px-3 py-2 rounded-xl transition-colors ${
                    isOverviewRoute
                      ? "bg-amber-50/90 dark:bg-amber-500/18 text-amber-950 dark:text-amber-200 font-bold border border-amber-200/75 dark:border-amber-400/35 shadow-xs"
                      : "text-[#171B2A] dark:text-slate-100 hover:bg-white/75 dark:hover:bg-white/[0.08] hover:text-slate-950 dark:hover:text-white font-semibold"
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <BookOpen
                      className={`h-4 w-4 ${isOverviewRoute ? "text-amber-700 dark:text-amber-300" : "text-slate-700 dark:text-slate-300"}`}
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
                className={`flex items-center justify-between px-3 py-2 rounded-xl transition-colors ${
                  isNotesRoute
                    ? "bg-amber-50/90 dark:bg-amber-500/18 text-amber-950 dark:text-amber-200 font-bold border border-amber-200/75 dark:border-amber-400/35 shadow-xs"
                    : "text-[#171B2A] dark:text-slate-100 hover:bg-white/75 dark:hover:bg-white/[0.08] hover:text-slate-950 dark:hover:text-white font-semibold"
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <FileText
                    className={`h-4 w-4 ${isNotesRoute ? "text-amber-700 dark:text-amber-300" : "text-slate-700 dark:text-slate-300"}`}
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
                className={`flex items-center justify-between px-3 py-2 rounded-xl transition-colors ${
                  isVideosRoute
                    ? "bg-violet-50/90 dark:bg-violet-500/20 text-violet-950 dark:text-violet-200 font-bold border border-violet-200/75 dark:border-violet-400/35 shadow-xs"
                    : "text-[#171B2A] dark:text-slate-100 hover:bg-white/75 dark:hover:bg-white/[0.08] hover:text-slate-950 dark:hover:text-white font-semibold"
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Video
                    className={`h-4 w-4 ${isVideosRoute ? "text-violet-700 dark:text-violet-300" : "text-slate-700 dark:text-slate-300"}`}
                  />
                  <span>Video Lectures</span>
                </div>
                {isVideosRoute && (
                  <span className="h-1.5 w-1.5 rounded-full bg-violet-600 dark:bg-violet-400" />
                )}
              </Link>

              <Link
                href="/app/dashboard?tab=pyqs"
                onClick={(e) => handleNavClick("/app/dashboard?tab=pyqs", e)}
                className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-[#171B2A] dark:text-slate-100 hover:bg-white/75 dark:hover:bg-white/[0.08] hover:text-slate-950 dark:hover:text-white font-semibold transition-colors"
              >
                <History className="h-4 w-4 text-slate-700 dark:text-slate-300" />
                <span>Previous Year Qs</span>
              </Link>

              <Link
                href="/app/dashboard?tab=tests"
                onClick={(e) => handleNavClick("/app/dashboard?tab=tests", e)}
                className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-[#171B2A] dark:text-slate-100 hover:bg-white/75 dark:hover:bg-white/[0.08] hover:text-slate-950 dark:hover:text-white font-semibold transition-colors"
              >
                <FileQuestion className="h-4 w-4 text-slate-700 dark:text-slate-300" />
                <span>Mock Tests</span>
              </Link>

              <div className="my-1 border-t border-slate-900/[0.08] dark:border-white/[0.08]" />

              <Link
                href="/app/dashboard?tab=settings"
                onClick={(e) =>
                  handleNavClick("/app/dashboard?tab=settings", e)
                }
                className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-slate-800 dark:text-slate-200 hover:bg-white/75 dark:hover:bg-white/[0.08] hover:text-slate-950 dark:hover:text-white font-semibold transition-colors"
              >
                <Settings className="h-4 w-4 text-slate-700 dark:text-slate-300" />
                <span>Settings</span>
              </Link>
            </nav>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
