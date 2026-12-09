"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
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

type FloatingNavMenuProps = {
  subjectId: string;
};

type DockSide = "left" | "right";

type SavedNavPosition = {
  side: DockSide;
  yPercent: number;
};

const STORAGE_KEY = "qoncepto_floating_nav_pos";
const DRAG_THRESHOLD_PX = 5;
const MIN_Y_PERCENT = 12;
const MAX_Y_PERCENT = 88;
const TAB_WIDTH_PX = 36;
const TAB_HEIGHT_PX = 86;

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

export function FloatingNavMenu({ subjectId }: FloatingNavMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [dockSide, setDockSide] = useState<DockSide>("left");
  const [yPercent, setYPercent] = useState<number>(50);

  // Active mid-air drag coordinates (null when docked on left/right edge)
  const [dragCoords, setDragCoords] = useState<{ x: number; y: number } | null>(
    null
  );

  const menuRef = useRef<HTMLDivElement>(null);
  const pointerStateRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    moved: boolean;
  } | null>(null);
  const suppressNextClickRef = useRef(false);

  const pathname = usePathname();
  const isNotesRoute =
    pathname?.startsWith(`/app/subjects/${subjectId}/notes`) ?? false;
  const isVideosRoute =
    pathname?.startsWith(`/app/subjects/${subjectId}/videos`) ?? false;
  const isOverviewRoute = !isNotesRoute && !isVideosRoute;

  // Hydrate saved comfort position after mount (prevents SSR hydration mismatch)
  useEffect(() => {
    const saved = readSavedPosition();
    if (!saved) return;
    queueMicrotask(() => {
      setDockSide(saved.side);
      setYPercent(saved.yPercent);
    });
  }, []);

  // Close when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }

    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isOpen]);

  // Close on Escape key
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setIsOpen(false);
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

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

    const clampedX = Math.max(
      0,
      Math.min(window.innerWidth - TAB_WIDTH_PX, e.clientX - TAB_WIDTH_PX / 2)
    );
    const clampedY = Math.max(
      TAB_HEIGHT_PX / 2 + 12,
      Math.min(window.innerHeight - TAB_HEIGHT_PX / 2 - 12, e.clientY)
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

  const isDragging = dragCoords !== null;
  const isRightDocked = dockSide === "right";

  // Keep popup cleanly inside viewport when docked near top or bottom edges
  const popupVerticalClass =
    yPercent < 28
      ? "top-0"
      : yPercent > 72
        ? "bottom-0"
        : "top-1/2 -translate-y-1/2";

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
    ? "rounded-2xl border scale-105 shadow-[0_14px_32px_-4px_rgba(24,24,41,0.22)] cursor-grabbing"
    : isRightDocked
      ? "rounded-l-2xl border border-r-0 shadow-[0_8px_24px_-4px_rgba(24,24,41,0.12)] cursor-grab active:cursor-grabbing"
      : "rounded-r-2xl border border-l-0 shadow-[0_8px_24px_-4px_rgba(24,24,41,0.12)] cursor-grab active:cursor-grabbing";

  const popupSidePositionClass = isRightDocked
    ? `right-11 origin-right ${
        isOpen
          ? "opacity-100 scale-100 pointer-events-auto translate-x-0"
          : "opacity-0 scale-95 pointer-events-none translate-x-3"
      }`
    : `left-11 origin-left ${
        isOpen
          ? "opacity-100 scale-100 pointer-events-auto translate-x-0"
          : "opacity-0 scale-95 pointer-events-none -translate-x-3"
      }`;

  return (
    <div
      ref={menuRef}
      style={containerStyle}
      className={`fixed z-50 flex items-center ${
        isDragging ? "" : "transition-[top] duration-200 ease-out"
      }`}
    >
      {/* Draggable Edge Switch Button */}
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
        className={`group flex flex-col items-center justify-center w-9 py-3 bg-white/95 backdrop-blur-xl border-slate-200/90 text-slate-700 hover:text-indigo-600 hover:bg-white transition-[background-color,color,box-shadow,transform] select-none touch-none focus:outline-none focus:ring-2 focus:ring-indigo-500/20 ${edgeTabShapeClass}`}
      >
        {isOpen ? (
          <X className="h-4 w-4 text-slate-600 group-hover:text-indigo-600 transition-transform pointer-events-none" />
        ) : (
          <Menu className="h-4 w-4 text-slate-600 group-hover:text-indigo-600 transition-transform pointer-events-none" />
        )}
        <span className="text-[9px] uppercase tracking-widest text-slate-400 mt-1.5 font-bold [writing-mode:vertical-rl] rotate-180 group-hover:text-indigo-600 transition-colors pointer-events-none">
          Menu
        </span>
      </button>

      {/* Floating Popup Navigation Menu */}
      <div
        className={`absolute ${popupVerticalClass} w-64 bg-white/95 backdrop-blur-2xl border border-slate-200/90 rounded-2xl shadow-[0_20px_45px_-8px_rgba(15,23,42,0.18)] p-3.5 flex flex-col gap-2.5 transition-all duration-200 ease-out ${popupSidePositionClass}`}
      >
        {/* Branding */}
        <div className="px-2 pb-2.5 border-b border-slate-100">
          <Logo size="sm" subtitle="Ed-Tech Portal" />
        </div>

        {/* Compact Nav Items */}
        <nav className="flex flex-col gap-1 text-xs">
          <Link
            href="/app/dashboard"
            onClick={() => setIsOpen(false)}
            className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-slate-600 hover:bg-slate-50 hover:text-slate-900 font-medium transition-colors"
          >
            <LayoutDashboard className="h-4 w-4 text-slate-400" />
            <span>Dashboard</span>
          </Link>

          <Link
            href={`/app/subjects/${subjectId}`}
            onClick={() => setIsOpen(false)}
            className={`flex items-center justify-between px-3 py-2 rounded-xl transition-colors ${
              isOverviewRoute
                ? "bg-amber-50 text-amber-900 font-bold border border-amber-200/60 shadow-xs"
                : "text-slate-600 hover:bg-slate-50 hover:text-slate-900 font-medium"
            }`}
          >
            <div className="flex items-center gap-2.5">
              <BookOpen
                className={`h-4 w-4 ${isOverviewRoute ? "text-amber-600" : "text-slate-400"}`}
              />
              <span>Subject Overview</span>
            </div>
            {isOverviewRoute && (
              <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
            )}
          </Link>

          <Link
            href={`/app/subjects/${subjectId}/notes`}
            onClick={() => setIsOpen(false)}
            className={`flex items-center justify-between px-3 py-2 rounded-xl transition-colors ${
              isNotesRoute
                ? "bg-amber-50 text-amber-900 font-bold border border-amber-200/60 shadow-xs"
                : "text-slate-600 hover:bg-slate-50 hover:text-slate-900 font-medium"
            }`}
          >
            <div className="flex items-center gap-2.5">
              <FileText
                className={`h-4 w-4 ${isNotesRoute ? "text-amber-600" : "text-slate-400"}`}
              />
              <span>Notes &amp; Units</span>
            </div>
            {isNotesRoute && (
              <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
            )}
          </Link>

          <Link
            href={`/app/subjects/${subjectId}/videos`}
            onClick={() => setIsOpen(false)}
            className={`flex items-center justify-between px-3 py-2 rounded-xl transition-colors ${
              isVideosRoute
                ? "bg-violet-50 text-violet-900 font-bold border border-violet-200/60 shadow-xs"
                : "text-slate-600 hover:bg-slate-50 hover:text-slate-900 font-medium"
            }`}
          >
            <div className="flex items-center gap-2.5">
              <Video
                className={`h-4 w-4 ${isVideosRoute ? "text-violet-600" : "text-slate-400"}`}
              />
              <span>Video Lectures</span>
            </div>
            {isVideosRoute && (
              <span className="h-1.5 w-1.5 rounded-full bg-violet-500" />
            )}
          </Link>

          <Link
            href={`/app/subjects/${subjectId}`}
            onClick={() => setIsOpen(false)}
            className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-slate-600 hover:bg-slate-50 hover:text-slate-900 font-medium transition-colors"
          >
            <History className="h-4 w-4 text-slate-400" />
            <span>Previous Year Qs</span>
          </Link>

          <Link
            href={`/app/subjects/${subjectId}`}
            onClick={() => setIsOpen(false)}
            className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-slate-600 hover:bg-slate-50 hover:text-slate-900 font-medium transition-colors"
          >
            <FileQuestion className="h-4 w-4 text-slate-400" />
            <span>Mock Tests</span>
          </Link>

          <div className="my-1 border-t border-slate-100" />

          <Link
            href="/app/dashboard"
            onClick={() => setIsOpen(false)}
            className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-slate-500 hover:bg-slate-50 hover:text-slate-800 font-medium transition-colors"
          >
            <Settings className="h-4 w-4 text-slate-400" />
            <span>Settings</span>
          </Link>
        </nav>
      </div>
    </div>
  );
}
