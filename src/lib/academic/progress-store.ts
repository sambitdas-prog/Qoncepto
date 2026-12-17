"use client";

import { useCallback, useSyncExternalStore } from "react";

export type ProgressResourceType = "video" | "notes" | "ppt" | "short_notes";

export type SubjectProgressMeta = {
  publishedNotes: string[];
  publishedVideos: string[];
  publishedPpts: string[];
  publishedShortNotes: string[];
  /** Maps unit_number (as string) -> list of published resource keys ("notes:<id>", "video:<id>") */
  unitResources: Record<string, string[]>;
};

export type SemesterProgressSnapshot = {
  isBatchProgress: boolean;
  subjects: Record<string, SubjectProgressMeta>;
  completedKeys: string[];
};

export type SubjectProgress = {
  readonly isBatchProgress: boolean;
  readonly totalPublished: number;
  readonly completedCount: number;
  readonly percentage: number;
  readonly completedUnits: readonly number[];
  readonly completedNoteUnits: readonly number[];
  readonly completedVideoUnits: readonly number[];
  readonly completedNotesCount: number;
  readonly totalPublishedNotes: number;
  readonly completedVideosCount: number;
  readonly totalPublishedVideos: number;
};

export type OverallProgress = {
  readonly isBatchProgress: boolean;
  readonly totalUnits: number;
  readonly completedUnits: number;
  readonly percentage: number;
  readonly completedSubjectsCount: number;
  readonly activeSubjectsCount: number;
  readonly totalSubjectsCount: number;
  readonly statusLabel: string;
  readonly colorClass: string;
  readonly strokeColor: string;
};

export const PROGRESS_EVENT = "qoncepto:progress-update";

export const EMPTY_PROGRESS: SubjectProgress = Object.freeze({
  isBatchProgress: false,
  totalPublished: 0,
  completedCount: 0,
  percentage: 0,
  completedUnits: Object.freeze([]) as readonly number[],
  completedNoteUnits: Object.freeze([]) as readonly number[],
  completedVideoUnits: Object.freeze([]) as readonly number[],
  completedNotesCount: 0,
  totalPublishedNotes: 0,
  completedVideosCount: 0,
  totalPublishedVideos: 0,
});

export const EMPTY_OVERALL_PROGRESS: OverallProgress = Object.freeze({
  isBatchProgress: false,
  totalUnits: 0,
  completedUnits: 0,
  percentage: 0,
  completedSubjectsCount: 0,
  activeSubjectsCount: 0,
  totalSubjectsCount: 0,
  statusLabel: "Blank",
  colorClass: "text-slate-400",
  strokeColor: "transparent",
});

// Single in-memory reactive store hydrated from server layout (zero localStorage drift)
let storeVersion = 0;
let storeIsBatch = false;
let storeSubjects: Record<string, SubjectProgressMeta> = {};
let storeCompletedSet = new Set<string>();
const listeners = new Set<() => void>();

const subjectCache = new Map<
  string,
  { version: number; progress: SubjectProgress }
>();
let overallCache: {
  version: number;
  fingerprint: string;
  progress: OverallProgress;
} = {
  version: -1,
  fingerprint: "",
  progress: EMPTY_OVERALL_PROGRESS,
};

function emitChange() {
  storeVersion += 1;
  subjectCache.clear();
  for (const listener of listeners) {
    listener();
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(PROGRESS_EVENT));
  }
}

export function makeResourceKey(
  resourceType: ProgressResourceType,
  resourceId: string
): string {
  return `${resourceType}:${resourceId}`;
}

/**
 * Hydrates the client progress store from the server-computed snapshot in
 * `StudentProfileProvider`. Safe to call on initial mount & route refreshes.
 */
export function hydrateProgressSnapshot(
  snapshot: SemesterProgressSnapshot
): void {
  storeIsBatch = snapshot.isBatchProgress;
  storeSubjects = snapshot.subjects;
  storeCompletedSet = new Set(snapshot.completedKeys);
  emitChange();
}

export function setResourceCompletionOptimistic(
  resourceType: ProgressResourceType,
  resourceId: string,
  completed: boolean
): void {
  const key = makeResourceKey(resourceType, resourceId);
  const already = storeCompletedSet.has(key);
  if (already === completed) return;

  const next = new Set(storeCompletedSet);
  if (completed) {
    next.add(key);
  } else {
    next.delete(key);
  }
  storeCompletedSet = next;
  emitChange();
}

export function clearAllProgressOptimistic(): void {
  storeCompletedSet = new Set();
  if (typeof window !== "undefined") {
    try {
      const toRemove: string[] = [];
      for (let i = 0; i < window.localStorage.length; i++) {
        const k = window.localStorage.key(i);
        if (k && k.startsWith("qoncepto_completed_")) {
          toRemove.push(k);
        }
      }
      for (const k of toRemove) {
        window.localStorage.removeItem(k);
      }
    } catch {
      // Ignore storage restrictions
    }
  }
  emitChange();
}

export function isResourceCompleted(
  resourceType: ProgressResourceType,
  resourceId: string
): boolean {
  return storeCompletedSet.has(makeResourceKey(resourceType, resourceId));
}

export function getIsBatchProgress(): boolean {
  return storeIsBatch;
}

export function subscribeProgress(callback: () => void): () => void {
  listeners.add(callback);
  return () => {
    listeners.delete(callback);
  };
}

export function getSubjectProgress(subjectId?: string): SubjectProgress {
  if (!subjectId) return EMPTY_PROGRESS;

  const cached = subjectCache.get(subjectId);
  if (cached && cached.version === storeVersion) {
    return cached.progress;
  }

  const meta = storeSubjects[subjectId];
  if (!meta) {
    return EMPTY_PROGRESS;
  }

  const totalPublishedNotes = meta.publishedNotes.length;
  let completedNotesCount = 0;
  for (const id of meta.publishedNotes) {
    if (storeCompletedSet.has(`notes:${id}`)) completedNotesCount++;
  }

  let totalPublishedVideos = 0;
  let completedVideosCount = 0;
  let totalPublishedPpts = 0;
  let completedPptsCount = 0;
  let totalPublishedShortNotes = 0;
  let completedShortNotesCount = 0;

  if (storeIsBatch) {
    totalPublishedVideos = meta.publishedVideos.length;
    for (const id of meta.publishedVideos) {
      if (storeCompletedSet.has(`video:${id}`)) completedVideosCount++;
    }

    totalPublishedPpts = meta.publishedPpts.length;
    for (const id of meta.publishedPpts) {
      if (storeCompletedSet.has(`ppt:${id}`)) completedPptsCount++;
    }

    totalPublishedShortNotes = meta.publishedShortNotes.length;
    for (const id of meta.publishedShortNotes) {
      if (storeCompletedSet.has(`short_notes:${id}`)) {
        completedShortNotesCount++;
      }
    }
  }

  const totalPublished =
    totalPublishedNotes +
    totalPublishedVideos +
    totalPublishedPpts +
    totalPublishedShortNotes;

  const completedCount =
    completedNotesCount +
    completedVideosCount +
    completedPptsCount +
    completedShortNotesCount;

  const percentage =
    totalPublished > 0
      ? Math.min(100, Math.round((completedCount / totalPublished) * 100))
      : 0;

  // Per-chapter completion lists:
  // - completedUnits: all published resources in that chapter (for user's tier) done
  // - completedNoteUnits: chapter's published notes PDF done
  // - completedVideoUnits: all published videos in that chapter done (paid batch only)
  const completedUnits: number[] = [];
  const completedNoteUnits: number[] = [];
  const completedVideoUnits: number[] = [];
  for (const [unitNumStr, keys] of Object.entries(meta.unitResources)) {
    const num = Number(unitNumStr);
    if (!Number.isFinite(num)) continue;

    const noteKeys = keys.filter((k) => k.startsWith("notes:"));
    if (noteKeys.length > 0 && noteKeys.every((k) => storeCompletedSet.has(k))) {
      completedNoteUnits.push(num);
    }

    if (storeIsBatch) {
      const videoKeys = keys.filter((k) => k.startsWith("video:"));
      if (
        videoKeys.length > 0 &&
        videoKeys.every((k) => storeCompletedSet.has(k))
      ) {
        completedVideoUnits.push(num);
      }
    }

    const scopedKeys = storeIsBatch ? keys : noteKeys;
    if (
      scopedKeys.length > 0 &&
      scopedKeys.every((k) => storeCompletedSet.has(k))
    ) {
      completedUnits.push(num);
    }
  }

  const progress: SubjectProgress = Object.freeze({
    isBatchProgress: storeIsBatch,
    totalPublished,
    completedCount,
    percentage,
    completedUnits: Object.freeze(completedUnits),
    completedNoteUnits: Object.freeze(completedNoteUnits),
    completedVideoUnits: Object.freeze(completedVideoUnits),
    completedNotesCount,
    totalPublishedNotes,
    completedVideosCount,
    totalPublishedVideos,
  });

  subjectCache.set(subjectId, { version: storeVersion, progress });
  return progress;
}

export function useSubjectProgress(subjectId?: string): SubjectProgress {
  const getSnapshot = useCallback(
    () => getSubjectProgress(subjectId),
    [subjectId]
  );
  return useSyncExternalStore(
    subscribeProgress,
    getSnapshot,
    () => EMPTY_PROGRESS
  );
}

export function useResourceCompleted(
  resourceType: ProgressResourceType,
  resourceId: string
): boolean {
  const getSnapshot = useCallback(
    () => isResourceCompleted(resourceType, resourceId),
    [resourceType, resourceId]
  );
  return useSyncExternalStore(subscribeProgress, getSnapshot, () => false);
}

export function useIsBatchProgress(): boolean {
  return useSyncExternalStore(
    subscribeProgress,
    getIsBatchProgress,
    () => false
  );
}

/**
 * Overall semester progress averages subject percentages across all subjects
 * that have at least 1 published resource (auto-adjusting as new subjects/items
 * are uploaded in Studio).
 */
export function getOverallProgress(
  subjects: Array<{ id: string; noteUnitsCount?: number }>
): OverallProgress {
  if (!subjects || subjects.length === 0) {
    return EMPTY_OVERALL_PROGRESS;
  }

  const fingerprint = subjects.map((s) => s.id).join("|");
  if (
    overallCache.version === storeVersion &&
    overallCache.fingerprint === fingerprint
  ) {
    return overallCache.progress;
  }

  let totalItems = 0;
  let completedItems = 0;
  let activeSubjectsCount = 0;
  let completedSubjectsCount = 0;
  let activePercentageSum = 0;

  for (const sub of subjects) {
    const sp = getSubjectProgress(sub.id);
    totalItems += sp.totalPublished;
    completedItems += sp.completedCount;

    if (sp.totalPublished > 0) {
      activeSubjectsCount += 1;
      activePercentageSum += sp.percentage;
      if (sp.completedCount >= sp.totalPublished) {
        completedSubjectsCount += 1;
      }
    }
  }

  const percentage =
    activeSubjectsCount > 0
      ? Math.min(100, Math.round(activePercentageSum / activeSubjectsCount))
      : 0;

  let statusLabel = "Blank";
  let colorClass = "text-slate-400";
  let strokeColor = "transparent";

  if (percentage === 0) {
    statusLabel = "Blank";
    colorClass = "text-slate-400";
    strokeColor = "transparent";
  } else if (percentage <= 25) {
    statusLabel = "Low";
    colorClass = "text-rose-500";
    strokeColor = "#f43f5e";
  } else if (percentage <= 50) {
    statusLabel = "Avg";
    colorClass = "text-amber-500";
    strokeColor = "#f59e0b";
  } else if (percentage <= 75) {
    statusLabel = "Better";
    colorClass = "text-yellow-500";
    strokeColor = "#eab308";
  } else {
    statusLabel = "Good";
    colorClass = "text-emerald-500";
    strokeColor = "#10b981";
  }

  const nextOverall: OverallProgress = Object.freeze({
    isBatchProgress: storeIsBatch,
    totalUnits: totalItems,
    completedUnits: completedItems,
    percentage,
    completedSubjectsCount,
    activeSubjectsCount,
    totalSubjectsCount: subjects.length,
    statusLabel,
    colorClass,
    strokeColor,
  });

  overallCache = {
    version: storeVersion,
    fingerprint,
    progress: nextOverall,
  };

  return nextOverall;
}

export function useOverallProgress(
  subjects: Array<{ id: string; noteUnitsCount?: number }>
): OverallProgress {
  const getSnapshot = useCallback(
    () => getOverallProgress(subjects),
    [subjects]
  );
  return useSyncExternalStore(
    subscribeProgress,
    getSnapshot,
    () => EMPTY_OVERALL_PROGRESS
  );
}
