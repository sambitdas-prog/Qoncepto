import "server-only";

import type { CurriculumSubject } from "@/lib/academic/student-context";
import type {
  ProgressResourceType,
  SemesterProgressSnapshot,
  SubjectProgressMeta,
} from "@/lib/academic/progress-store";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

interface PublishedUnitRow {
  id: string;
  subject_id: string;
  unit_number: number;
  pdf_storage_path: string | null;
}

interface PublishedTopicRow {
  id: string;
  subject_id: string;
  note_unit_id: string;
  video_storage_path: string | null;
  visibility?: string | null;
  video_status?: string | null;
}

interface ProgressRow {
  subject_id: string;
  resource_type: string;
  resource_id: string;
}

function isNonEmptyPath(value: unknown): boolean {
  return typeof value === "string" && value.trim().length > 0;
}

function isResourceType(value: string): value is ProgressResourceType {
  return (
    value === "notes" ||
    value === "video" ||
    value === "ppt" ||
    value === "short_notes"
  );
}

/**
 * Computes the server-authoritative dynamic study progress snapshot for a
 * student's current semester in 3 parallel lightweight queries:
 *
 * - Paid Semester Batch / Year Combo users: tracks ALL 4 published sections
 *   (Chapter Notes + Video Lectures + Teacher PPTs + Short Notes).
 * - Free users: tracks ONLY published Chapter Notes (free-of-cost notes).
 *
 * Percentages auto-update the instant any new resource is uploaded in Studio.
 */
export async function getStudentSemesterProgressSnapshot(
  userId: string,
  subjects: CurriculumSubject[],
  hasSemesterOrYearBatch: boolean
): Promise<SemesterProgressSnapshot> {
  const emptySubjects: Record<string, SubjectProgressMeta> = {};
  for (const s of subjects) {
    emptySubjects[s.id] = {
      publishedNotes: [],
      publishedVideos: [],
      publishedPpts: [],
      publishedShortNotes: [],
      unitResources: {},
    };
  }

  if (!userId || subjects.length === 0) {
    return {
      isBatchProgress: hasSemesterOrYearBatch,
      subjects: emptySubjects,
      completedKeys: [],
    };
  }

  const admin = createAdminSupabaseClient();
  if (!admin) {
    return {
      isBatchProgress: hasSemesterOrYearBatch,
      subjects: emptySubjects,
      completedKeys: [],
    };
  }

  const subjectIds = subjects.map((s) => s.id);

  try {
    const [unitsRes, topicsRes, progressRes] = await Promise.all([
      admin
        .from("subject_note_units")
        .select("id, subject_id, unit_number, pdf_storage_path")
        .in("subject_id", subjectIds)
        .eq("is_active", true),
      hasSemesterOrYearBatch
        ? admin
            .from("subject_note_topics")
            .select(
              "id, subject_id, note_unit_id, video_storage_path, visibility, video_status"
            )
            .in("subject_id", subjectIds)
            .eq("is_active", true)
            .not("video_storage_path", "is", null)
        : Promise.resolve({ data: [] as PublishedTopicRow[], error: null }),
      admin
        .from("student_resource_progress")
        .select("subject_id, resource_type, resource_id")
        .eq("user_id", userId)
        .in("subject_id", subjectIds),
    ]);

    const unitNumberById = new Map<string, number>();

    if (!unitsRes.error && unitsRes.data) {
      const unitsBySubject = new Map<string, PublishedUnitRow[]>();
      for (const row of unitsRes.data as PublishedUnitRow[]) {
        unitNumberById.set(row.id, row.unit_number);
        const list = unitsBySubject.get(row.subject_id) ?? [];
        list.push(row);
        unitsBySubject.set(row.subject_id, list);
      }

      for (const [subId, rows] of unitsBySubject.entries()) {
        const bucket = emptySubjects[subId];
        if (!bucket) continue;

        // Prefer units with explicit `pdf_storage_path` (uploaded via Studio);
        // fall back to all active units for legacy canonical-path PDFs.
        const explicitRows = rows.filter((r) =>
          isNonEmptyPath(r.pdf_storage_path)
        );
        const trackedRows = explicitRows.length > 0 ? explicitRows : rows;

        for (const row of trackedRows) {
          bucket.publishedNotes.push(row.id);
          const unitKey = String(row.unit_number);
          if (!bucket.unitResources[unitKey]) {
            bucket.unitResources[unitKey] = [];
          }
          bucket.unitResources[unitKey].push(`notes:${row.id}`);
        }
      }
    }

    if (hasSemesterOrYearBatch && !topicsRes.error && topicsRes.data) {
      for (const row of topicsRes.data as PublishedTopicRow[]) {
        const bucket = emptySubjects[row.subject_id];
        if (!bucket) continue;
        const isPublished =
          row.visibility === undefined ||
          row.visibility === null ||
          row.visibility === "published";
        const isReady =
          row.video_status === undefined ||
          row.video_status === null ||
          row.video_status === "ready";
        if (isPublished && isReady && isNonEmptyPath(row.video_storage_path)) {
          bucket.publishedVideos.push(row.id);
          const unitNum = unitNumberById.get(row.note_unit_id);
          if (unitNum !== undefined) {
            const unitKey = String(unitNum);
            if (!bucket.unitResources[unitKey]) {
              bucket.unitResources[unitKey] = [];
            }
            bucket.unitResources[unitKey].push(`video:${row.id}`);
          }
        }
      }
    }

    // Build set of valid trackable keys so stale/unpublished rows never inflate %
    const validKeySet = new Set<string>();
    for (const meta of Object.values(emptySubjects)) {
      for (const id of meta.publishedNotes) validKeySet.add(`notes:${id}`);
      if (hasSemesterOrYearBatch) {
        for (const id of meta.publishedVideos) validKeySet.add(`video:${id}`);
        for (const id of meta.publishedPpts) validKeySet.add(`ppt:${id}`);
        for (const id of meta.publishedShortNotes) {
          validKeySet.add(`short_notes:${id}`);
        }
      }
    }

    const completedKeys: string[] = [];
    if (!progressRes.error && progressRes.data) {
      for (const row of progressRes.data as ProgressRow[]) {
        if (!isResourceType(row.resource_type)) continue;
        if (!hasSemesterOrYearBatch && row.resource_type !== "notes") continue;
        const key = `${row.resource_type}:${row.resource_id}`;
        if (validKeySet.has(key)) {
          completedKeys.push(key);
        }
      }
    }

    return {
      isBatchProgress: hasSemesterOrYearBatch,
      subjects: emptySubjects,
      completedKeys,
    };
  } catch {
    return {
      isBatchProgress: hasSemesterOrYearBatch,
      subjects: emptySubjects,
      completedKeys: [],
    };
  }
}
