"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";

export interface VideoChapter {
  title: string;
  time_seconds: number;
}

export interface ActiveVideoLecture {
  subjectId: string;
  unitId: string;
  unitNumber: number;
  unitTitle: string;
  topicId: string;
  topicNumber: string;
  title: string;
  watchHref: string;
  posterUrl?: string | null;
  chapters?: VideoChapter[] | null;
  nextLecture?: { href: string; title: string } | null;
  studentId?: string;
  studentName?: string;
  studentEmail?: string;
}

export interface InlineDockTarget {
  topicId: string;
  el: HTMLDivElement;
  isTheaterMode: boolean;
  onToggleTheaterMode?: () => void;
}

export type PlayerMode = "inline" | "pip";

interface VideoPipContextValue {
  lecture: ActiveVideoLecture | null;
  mode: PlayerMode;
  dock: InlineDockTarget | null;
  seekRequest: { timeSeconds: number; seq: number } | null;
  activateLecture: (next: ActiveVideoLecture) => void;
  registerDock: (target: InlineDockTarget) => void;
  unregisterDock: (topicId: string, el: HTMLDivElement) => void;
  enterPip: () => void;
  restoreToInline: (topicId?: string) => void;
  markPendingRestore: (topicId: string) => void;
  closePlayer: () => void;
  requestSeek: (timeSeconds: number) => void;
}

const VideoPipContext = createContext<VideoPipContextValue | null>(null);

const AUTH_ROUTE_PREFIXES = [
  "/sign-in",
  "/sign-up",
  "/reset-password",
  "/onboarding",
];

export function VideoPipProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [lecture, setLecture] = useState<ActiveVideoLecture | null>(null);
  const [mode, setMode] = useState<PlayerMode>("inline");
  const [dock, setDock] = useState<InlineDockTarget | null>(null);
  const [seekRequest, setSeekRequest] = useState<{
    timeSeconds: number;
    seq: number;
  } | null>(null);

  const pendingRestoreTopicRef = useRef<string | null>(null);
  const lectureTopicRef = useRef<string | null>(null);
  const modeRef = useRef<PlayerMode>("inline");
  const dockRef = useRef<InlineDockTarget | null>(null);

  useEffect(() => {
    lectureTopicRef.current = lecture?.topicId ?? null;
  }, [lecture]);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(() => {
    dockRef.current = dock;
  }, [dock]);

  // Automatically close playback if the user navigates to auth/onboarding routes
  useEffect(() => {
    if (
      pathname &&
      AUTH_ROUTE_PREFIXES.some(
        (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
      )
    ) {
      pendingRestoreTopicRef.current = null;
      queueMicrotask(() => {
        setLecture(null);
        setMode("inline");
        setDock(null);
      });
    }
  }, [pathname]);

  // When docked inline and the watch page unmounts without entering PiP, close the inline player
  // on the next animation frame (gives Next.js topic-to-topic transitions a frame to hand off cleanly).
  useEffect(() => {
    if (!lecture || mode !== "inline" || dock !== null) return;
    const raf = window.requestAnimationFrame(() => {
      if (modeRef.current === "inline" && dockRef.current === null) {
        setLecture(null);
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [lecture, mode, dock]);

  const activateLecture = useCallback((next: ActiveVideoLecture) => {
    setLecture((prev) => {
      if (
        prev &&
        prev.topicId === next.topicId &&
        prev.title === next.title &&
        prev.nextLecture?.href === next.nextLecture?.href &&
        prev.chapters === next.chapters
      ) {
        return prev;
      }
      if (prev && prev.topicId === next.topicId) {
        return { ...prev, ...next };
      }
      pendingRestoreTopicRef.current = null;
      setMode("inline");
      return next;
    });
  }, []);

  const registerDock = useCallback((target: InlineDockTarget) => {
    setDock((prev) => {
      if (
        prev &&
        prev.topicId === target.topicId &&
        prev.el === target.el &&
        prev.isTheaterMode === target.isTheaterMode
      ) {
        return prev;
      }
      return target;
    });
    if (pendingRestoreTopicRef.current === target.topicId) {
      pendingRestoreTopicRef.current = null;
      setMode("inline");
    }
  }, []);

  const unregisterDock = useCallback((topicId: string, el: HTMLDivElement) => {
    setDock((prev) => {
      if (prev && prev.topicId === topicId && prev.el === el) {
        return null;
      }
      return prev;
    });
  }, []);

  const enterPip = useCallback(() => {
    if (!lectureTopicRef.current) return;
    pendingRestoreTopicRef.current = null;
    setMode("pip");
  }, []);

  const restoreToInline = useCallback((topicId?: string) => {
    if (topicId && lectureTopicRef.current !== topicId) return;
    pendingRestoreTopicRef.current = null;
    setMode("inline");
  }, []);

  const markPendingRestore = useCallback((topicId: string) => {
    pendingRestoreTopicRef.current = topicId;
  }, []);

  const closePlayer = useCallback(() => {
    pendingRestoreTopicRef.current = null;
    setLecture(null);
    setMode("inline");
  }, []);

  const requestSeek = useCallback((timeSeconds: number) => {
    setSeekRequest((prev) => ({
      timeSeconds,
      seq: (prev?.seq ?? 0) + 1,
    }));
  }, []);

  const value = useMemo<VideoPipContextValue>(
    () => ({
      lecture,
      mode,
      dock,
      seekRequest,
      activateLecture,
      registerDock,
      unregisterDock,
      enterPip,
      restoreToInline,
      markPendingRestore,
      closePlayer,
      requestSeek,
    }),
    [
      lecture,
      mode,
      dock,
      seekRequest,
      activateLecture,
      registerDock,
      unregisterDock,
      enterPip,
      restoreToInline,
      markPendingRestore,
      closePlayer,
      requestSeek,
    ]
  );

  return (
    <VideoPipContext.Provider value={value}>
      {children}
    </VideoPipContext.Provider>
  );
}

export function useVideoPip() {
  return useContext(VideoPipContext);
}
