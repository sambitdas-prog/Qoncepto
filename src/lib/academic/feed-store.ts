"use client";

import { useEffect, useMemo, useState } from "react";
import type { CurriculumSubject } from "@/lib/academic/student-context";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";

export type SubjectUpdateType =
  | "video"
  | "notes"
  | "ppt"
  | "short_notes"
  | "announcement";

export type SubjectUpdateItem = {
  id: string;
  subjectId: string;
  subjectName: string;
  subjectCode: string;
  type: SubjectUpdateType;
  title: string;
  href: string;
  createdAt: number;
};

interface RealtimeBroadcastPayload {
  id?: string;
  subject_id?: string;
  unit_number?: number | null;
  topic_id?: string | null;
  update_type?: string;
  title?: string;
  created_at?: string;
}

export function formatRelativeTime(timestampMs: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestampMs) / 1000));
  if (diffSec < 60) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour}h ago`;
  const diffDays = Math.floor(diffHour / 24);
  if (diffDays === 1) return "Yesterday";
  if (diffDays < 7) return `${diffDays}d ago`;
  return new Date(timestampMs).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

function normalizeType(raw?: string): SubjectUpdateType {
  if (
    raw === "video" ||
    raw === "notes" ||
    raw === "ppt" ||
    raw === "short_notes" ||
    raw === "announcement"
  ) {
    return raw;
  }
  return "notes";
}

function buildBroadcastHref(
  subjectId: string,
  type: SubjectUpdateType,
  unitNumber: number | null,
  topicId: string | null
): string {
  if (type === "video" && unitNumber && topicId) {
    return `/app/subjects/${subjectId}/videos/${unitNumber}/${topicId}`;
  }
  if (type === "video" && unitNumber) {
    return `/app/subjects/${subjectId}/videos/${unitNumber}`;
  }
  if (type === "notes" && unitNumber) {
    return `/app/subjects/${subjectId}/notes/${unitNumber}`;
  }
  return `/app/subjects/${subjectId}`;
}

/**
 * Real-time batch updates broadcaster hook.
 * - Dormant (`[]`, zero network/WebSocket usage) when `hasPurchasedBatch` is false.
 * - For purchased semester/subject batch students, streams live `INSERT` broadcasts
 *   from `public.batch_update_broadcasts` via Supabase Realtime and resyncs on tab focus.
 */
export function useBatchUpdatesBroadcaster({
  hasPurchasedBatch,
  semesterNumber,
  purchasedSubjectIds,
  subjects,
  initialUpdates,
}: {
  hasPurchasedBatch: boolean;
  semesterNumber: number;
  purchasedSubjectIds: string[];
  subjects: CurriculumSubject[];
  initialUpdates: SubjectUpdateItem[];
}): SubjectUpdateItem[] {
  const [updates, setUpdates] = useState<SubjectUpdateItem[]>(
    hasPurchasedBatch ? initialUpdates : []
  );

  const purchasedSet = useMemo(
    () => new Set(purchasedSubjectIds),
    [purchasedSubjectIds]
  );
  const subjectMap = useMemo(
    () => new Map(subjects.map((s) => [s.id, s])),
    [subjects]
  );

  useEffect(() => {
    if (!hasPurchasedBatch || purchasedSubjectIds.length === 0) {
      queueMicrotask(() => setUpdates([]));
      return;
    }

    const supabase = createBrowserSupabaseClient();
    const channel = supabase
      .channel(`qoncepto-batch-updates-sem-${semesterNumber}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "batch_update_broadcasts",
          filter: `semester_number=eq.${semesterNumber}`,
        },
        (payload) => {
          const row = (payload.new ?? {}) as RealtimeBroadcastPayload;
          if (!row.id || !row.subject_id || !row.title) return;
          if (!purchasedSet.has(row.subject_id)) return;
          const subj = subjectMap.get(row.subject_id);
          if (!subj) return;

          const type = normalizeType(row.update_type);
          const nextItem: SubjectUpdateItem = {
            id: row.id,
            subjectId: subj.id,
            subjectName: subj.name,
            subjectCode: subj.code,
            type,
            title: row.title,
            href: buildBroadcastHref(
              subj.id,
              type,
              typeof row.unit_number === "number" ? row.unit_number : null,
              typeof row.topic_id === "string" ? row.topic_id : null
            ),
            createdAt: row.created_at ? Date.parse(row.created_at) : Date.now(),
          };

          setUpdates((prev) => {
            if (prev.some((item) => item.id === nextItem.id)) return prev;
            return [nextItem, ...prev].slice(0, 10);
          });
        }
      )
      .subscribe();

    const syncOnVisible = async () => {
      if (document.hidden) return;
      try {
        const res = await fetch("/api/dashboard/updates", {
          cache: "no-store",
        });
        if (!res.ok) return;
        const json = (await res.json()) as {
          hasPurchasedBatch?: boolean;
          updates?: SubjectUpdateItem[];
        };
        if (json.hasPurchasedBatch && Array.isArray(json.updates)) {
          setUpdates(json.updates);
        } else {
          setUpdates([]);
        }
      } catch {
        // Silent network retry next focus
      }
    };

    document.addEventListener("visibilitychange", syncOnVisible);

    return () => {
      document.removeEventListener("visibilitychange", syncOnVisible);
      void supabase.removeChannel(channel);
    };
  }, [
    hasPurchasedBatch,
    semesterNumber,
    purchasedSubjectIds.length,
    purchasedSet,
    subjectMap,
  ]);

  return hasPurchasedBatch ? updates : [];
}
