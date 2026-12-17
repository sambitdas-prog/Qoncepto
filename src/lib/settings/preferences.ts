"use client";

import { useCallback, useSyncExternalStore } from "react";

export type PdfReadingTint = "white" | "sepia" | "dark";

export interface BatchBroadcastPrefs {
  enabled: boolean;
  notes: boolean;
  video: boolean;
  pyqsPpts: boolean;
}

export interface AppPreferences {
  reduceMotion: boolean;
  videoResume: boolean;
  pdfTint: PdfReadingTint;
  broadcasts: BatchBroadcastPrefs;
}

export const APP_PREFS_STORAGE_KEY = "qoncepto_app_prefs";
const PREFS_EVENT = "qoncepto:prefs-change";
const VIDEO_POS_PREFIX = "qoncepto_video_pos_";
const MAX_SAVED_VIDEO_POSITIONS = 60;

export const DEFAULT_APP_PREFERENCES: AppPreferences = Object.freeze({
  reduceMotion: false,
  videoResume: true,
  pdfTint: "white",
  broadcasts: Object.freeze({
    enabled: true,
    notes: true,
    video: true,
    pyqsPpts: true,
  }),
});

let cachedRaw: string | null = "__init__";
let cachedSnapshot: AppPreferences = DEFAULT_APP_PREFERENCES;

function parsePreferences(raw: string | null): AppPreferences {
  if (!raw) return DEFAULT_APP_PREFERENCES;
  try {
    const parsed = JSON.parse(raw) as Partial<AppPreferences> & {
      broadcasts?: Partial<BatchBroadcastPrefs>;
    };
    const pdfTint: PdfReadingTint =
      parsed.pdfTint === "sepia" || parsed.pdfTint === "dark"
        ? parsed.pdfTint
        : "white";
    return {
      reduceMotion: Boolean(parsed.reduceMotion),
      videoResume:
        typeof parsed.videoResume === "boolean" ? parsed.videoResume : true,
      pdfTint,
      broadcasts: {
        enabled:
          typeof parsed.broadcasts?.enabled === "boolean"
            ? parsed.broadcasts.enabled
            : true,
        notes:
          typeof parsed.broadcasts?.notes === "boolean"
            ? parsed.broadcasts.notes
            : true,
        video:
          typeof parsed.broadcasts?.video === "boolean"
            ? parsed.broadcasts.video
            : true,
        pyqsPpts:
          typeof parsed.broadcasts?.pyqsPpts === "boolean"
            ? parsed.broadcasts.pyqsPpts
            : true,
      },
    };
  } catch {
    return DEFAULT_APP_PREFERENCES;
  }
}

export function readAppPreferences(): AppPreferences {
  if (typeof window === "undefined") return DEFAULT_APP_PREFERENCES;
  try {
    const raw = window.localStorage.getItem(APP_PREFS_STORAGE_KEY);
    if (raw === cachedRaw) return cachedSnapshot;
    cachedRaw = raw;
    cachedSnapshot = parsePreferences(raw);
    return cachedSnapshot;
  } catch {
    return DEFAULT_APP_PREFERENCES;
  }
}

export function updateAppPreferences(
  updater: (prev: AppPreferences) => AppPreferences
): AppPreferences {
  const prev = readAppPreferences();
  const next = updater(prev);
  const serialized = JSON.stringify(next);
  cachedRaw = serialized;
  cachedSnapshot = next;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(APP_PREFS_STORAGE_KEY, serialized);
    } catch {
      // Ignore storage quota / privacy restrictions
    }
    window.dispatchEvent(new Event(PREFS_EVENT));
  }
  return next;
}

function subscribePrefs(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handleStorage = (e: StorageEvent) => {
    if (e.key === APP_PREFS_STORAGE_KEY || e.key === null) {
      onStoreChange();
    }
  };
  window.addEventListener(PREFS_EVENT, onStoreChange);
  window.addEventListener("storage", handleStorage);
  return () => {
    window.removeEventListener(PREFS_EVENT, onStoreChange);
    window.removeEventListener("storage", handleStorage);
  };
}

export function useAppPreferences(): {
  prefs: AppPreferences;
  updatePrefs: (updater: (prev: AppPreferences) => AppPreferences) => void;
} {
  const prefs = useSyncExternalStore(
    subscribePrefs,
    readAppPreferences,
    () => DEFAULT_APP_PREFERENCES
  );
  const updatePrefs = useCallback(
    (updater: (prev: AppPreferences) => AppPreferences) => {
      updateAppPreferences(updater);
    },
    []
  );
  return { prefs, updatePrefs };
}

// Per-lecture video playback timestamp persistence
export function readVideoResumeTime(topicId: string): number | null {
  if (typeof window === "undefined" || !topicId) return null;
  try {
    const raw = window.localStorage.getItem(`${VIDEO_POS_PREFIX}${topicId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { t?: number };
    return typeof parsed.t === "number" && Number.isFinite(parsed.t) && parsed.t >= 3
      ? parsed.t
      : null;
  } catch {
    return null;
  }
}

export function saveVideoResumeTime(
  topicId: string,
  timeSeconds: number,
  durationSeconds: number
): void {
  if (typeof window === "undefined" || !topicId) return;
  if (!Number.isFinite(timeSeconds) || timeSeconds < 0) return;
  const key = `${VIDEO_POS_PREFIX}${topicId}`;

  try {
    // Clear timestamp once essentially finished or back at start (< 3s)
    if (
      timeSeconds < 3 ||
      (durationSeconds > 15 && timeSeconds >= durationSeconds - 5)
    ) {
      window.localStorage.removeItem(key);
      return;
    }

    window.localStorage.setItem(
      key,
      JSON.stringify({ t: Math.floor(timeSeconds), u: Date.now() })
    );

    // Keep localStorage tidy (cap at MAX_SAVED_VIDEO_POSITIONS entries)
    const entries: Array<{ key: string; u: number }> = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (!k || !k.startsWith(VIDEO_POS_PREFIX)) continue;
      try {
        const val = JSON.parse(window.localStorage.getItem(k) || "{}") as {
          u?: number;
        };
        entries.push({ key: k, u: typeof val.u === "number" ? val.u : 0 });
      } catch {
        entries.push({ key: k, u: 0 });
      }
    }
    if (entries.length > MAX_SAVED_VIDEO_POSITIONS) {
      entries.sort((a, b) => a.u - b.u);
      const excess = entries.length - MAX_SAVED_VIDEO_POSITIONS;
      for (let i = 0; i < excess; i++) {
        window.localStorage.removeItem(entries[i].key);
      }
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function clearVideoResumeTime(topicId: string): void {
  if (typeof window === "undefined" || !topicId) return;
  try {
    window.localStorage.removeItem(`${VIDEO_POS_PREFIX}${topicId}`);
  } catch {
    // Ignore storage restrictions
  }
}
