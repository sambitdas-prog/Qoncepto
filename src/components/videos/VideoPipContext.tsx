"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

export interface PipVideoSession {
  /** Unique monotonic key so each openPip() call mounts cleanly once without ever re-triggering on time updates */
  sessionId: number;
  subjectId: string;
  unitId: string;
  unitNumber: number;
  unitTitle: string;
  topicId: string;
  topicNumber: string;
  title: string;
  watchHref: string;
  streamUrl: string;
  isHls: boolean;
  posterUrl?: string | null;
  initialTime: number;
  initialPlaying: boolean;
  initialVolume: number;
  initialMuted: boolean;
  initialPlaybackRate: number;
  studentId?: string;
  studentName?: string;
  studentEmail?: string;
}

export interface PipPlaybackSnapshot {
  currentTime: number;
  isPlaying: boolean;
  playbackRate: number;
}

interface VideoPipContextValue {
  session: PipVideoSession | null;
  openPip: (next: Omit<PipVideoSession, "sessionId">) => void;
  closePip: () => void;
  /**
   * Ref-backed live playback state (ZERO React re-renders per second -> zero HLS reload / zero jitter).
   */
  reportLivePlayback: (snapshot: Partial<PipPlaybackSnapshot>) => void;
  getLivePlayback: () => PipPlaybackSnapshot;
  saveRestoreSnapshot: (topicId: string, snapshot: PipPlaybackSnapshot) => void;
  consumeRestoreSnapshot: (topicId: string) => PipPlaybackSnapshot | null;
}

const VideoPipContext = createContext<VideoPipContextValue | null>(null);

export function VideoPipProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<PipVideoSession | null>(null);
  const sessionSeqRef = useRef(0);

  // Mutable ref stores live playback progress with ZERO React state churn
  const livePlaybackRef = useRef<PipPlaybackSnapshot>({
    currentTime: 0,
    isPlaying: false,
    playbackRate: 1,
  });

  // Ref map stores restore snapshots when returning from PiP to the watch page
  const restoreMapRef = useRef<Record<string, PipPlaybackSnapshot>>({});

  const openPip = useCallback((next: Omit<PipVideoSession, "sessionId">) => {
    sessionSeqRef.current += 1;
    livePlaybackRef.current = {
      currentTime: next.initialTime,
      isPlaying: next.initialPlaying,
      playbackRate: next.initialPlaybackRate,
    };
    setSession({
      ...next,
      sessionId: sessionSeqRef.current,
    });
  }, []);

  const closePip = useCallback(() => {
    setSession(null);
  }, []);

  const reportLivePlayback = useCallback(
    (patch: Partial<PipPlaybackSnapshot>) => {
      livePlaybackRef.current = {
        ...livePlaybackRef.current,
        ...patch,
      };
    },
    []
  );

  const getLivePlayback = useCallback((): PipPlaybackSnapshot => {
    return { ...livePlaybackRef.current };
  }, []);

  const saveRestoreSnapshot = useCallback(
    (topicId: string, snapshot: PipPlaybackSnapshot) => {
      restoreMapRef.current[topicId] = snapshot;
    },
    []
  );

  const consumeRestoreSnapshot = useCallback(
    (topicId: string): PipPlaybackSnapshot | null => {
      const snap = restoreMapRef.current[topicId] ?? null;
      if (snap) {
        delete restoreMapRef.current[topicId];
      }
      return snap;
    },
    []
  );

  const contextValue = useMemo<VideoPipContextValue>(
    () => ({
      session,
      openPip,
      closePip,
      reportLivePlayback,
      getLivePlayback,
      saveRestoreSnapshot,
      consumeRestoreSnapshot,
    }),
    [
      session,
      openPip,
      closePip,
      reportLivePlayback,
      getLivePlayback,
      saveRestoreSnapshot,
      consumeRestoreSnapshot,
    ]
  );

  return (
    <VideoPipContext.Provider value={contextValue}>
      {children}
    </VideoPipContext.Provider>
  );
}

export function useVideoPip() {
  return useContext(VideoPipContext);
}
