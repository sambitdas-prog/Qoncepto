import type { SubjectUpdateItem, SubjectUpdateType } from "@/lib/academic/feed-store";
import type { CurriculumSubject } from "@/lib/academic/student-context";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

export interface StudentBatchUpdatesResult {
  hasPurchasedBatch: boolean;
  /** True only when the student has an active Semester Batch or Year Combo covering this semester */
  hasSemesterBatch: boolean;
  purchasedSubjectIds: string[];
  updates: SubjectUpdateItem[];
}

interface EntitlementRow {
  semester_number: number | null;
  semester_numbers: number[] | null;
  subject_id: string | null;
  starts_at: string | null;
  expires_at: string | null;
}

interface BroadcastRow {
  id: string;
  subject_id: string;
  unit_number: number | null;
  topic_id: string | null;
  update_type: string;
  title: string;
  created_at: string;
}

function normalizeUpdateType(raw: string): SubjectUpdateType {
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

function buildUpdateHref(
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
 * Server-authoritative batch entitlement check & real-time upload feed loader.
 *
 * Fail-closed design:
 * - Free users (no active row in `public.user_entitlements` covering their
 *   semester or curriculum subjects) ALWAYS receive `hasPurchasedBatch: false`
 *   and `updates: []`.
 * - Purchased batch users receive only updates belonging to subjects inside
 *   their active purchased batch.
 */
export async function getStudentBatchUpdates(
  userId: string,
  semesterNumber: number,
  subjects: CurriculumSubject[]
): Promise<StudentBatchUpdatesResult> {
  if (!userId || subjects.length === 0) {
    return {
      hasPurchasedBatch: false,
      hasSemesterBatch: false,
      purchasedSubjectIds: [],
      updates: [],
    };
  }

  try {
    const admin = createAdminSupabaseClient();
    if (!admin) {
      return {
        hasPurchasedBatch: false,
        hasSemesterBatch: false,
        purchasedSubjectIds: [],
        updates: [],
      };
    }
    const nowMs = Date.now();

    // 1. Verify active purchased batch entitlements for this student
    const { data: entitlementRows, error: entError } = await admin
      .from("user_entitlements")
      .select("semester_number, semester_numbers, subject_id, starts_at, expires_at")
      .eq("user_id", userId)
      .eq("status", "active");

    if (entError || !entitlementRows || entitlementRows.length === 0) {
      return {
        hasPurchasedBatch: false,
        hasSemesterBatch: false,
        purchasedSubjectIds: [],
        updates: [],
      };
    }

    const activeEntitlements = (entitlementRows as EntitlementRow[]).filter((row) => {
      const startsOk = !row.starts_at || Date.parse(row.starts_at) <= nowMs;
      const expiresOk = !row.expires_at || Date.parse(row.expires_at) > nowMs;
      return startsOk && expiresOk;
    });

    if (activeEntitlements.length === 0) {
      return {
        hasPurchasedBatch: false,
        hasSemesterBatch: false,
        purchasedSubjectIds: [],
        updates: [],
      };
    }

    // Determine which of the student's current semester subjects are covered by purchased batches
    const hasSemesterBatch = activeEntitlements.some(
      (e) =>
        e.semester_number === semesterNumber ||
        (Array.isArray(e.semester_numbers) &&
          e.semester_numbers.includes(semesterNumber))
    );

    const directSubjectSet = new Set(
      activeEntitlements
        .map((e) => e.subject_id)
        .filter((id): id is string => Boolean(id))
    );

    const purchasedSubjects = hasSemesterBatch
      ? subjects
      : subjects.filter((s) => directSubjectSet.has(s.id));

    if (purchasedSubjects.length === 0) {
      return {
        hasPurchasedBatch: false,
        hasSemesterBatch: false,
        purchasedSubjectIds: [],
        updates: [],
      };
    }

    const purchasedSubjectIds = purchasedSubjects.map((s) => s.id);
    const subjectMap = new Map(purchasedSubjects.map((s) => [s.id, s]));

    // 2. Fetch latest broadcast updates strictly scoped to purchased subjects
    const { data: broadcastRows, error: broadcastError } = await admin
      .from("batch_update_broadcasts")
      .select("id, subject_id, unit_number, topic_id, update_type, title, created_at")
      .in("subject_id", purchasedSubjectIds)
      .order("created_at", { ascending: false })
      .limit(10);

    if (!broadcastError && broadcastRows && broadcastRows.length > 0) {
      const mapped: SubjectUpdateItem[] = [];
      for (const row of broadcastRows as BroadcastRow[]) {
        const subj = subjectMap.get(row.subject_id);
        if (!subj) continue;
        const type = normalizeUpdateType(row.update_type);
        const createdAt = Date.parse(row.created_at) || nowMs;
        mapped.push({
          id: row.id,
          subjectId: subj.id,
          subjectName: subj.name,
          subjectCode: subj.code,
          type,
          title: row.title,
          href: buildUpdateHref(subj.id, type, row.unit_number, row.topic_id),
          createdAt,
        });
      }
      return {
        hasPurchasedBatch: true,
        hasSemesterBatch,
        purchasedSubjectIds,
        updates: mapped,
      };
    }

    // 3. Fallback for existing uploads already present in subject_note_units / topics
    //    when a student has an active purchased batch before triggers emitted rows.
    const [unitsRes, topicsRes] = await Promise.all([
      admin
        .from("subject_note_units")
        .select("id, subject_id, unit_number, title, pdf_storage_path, updated_at")
        .in("subject_id", purchasedSubjectIds)
        .eq("is_active", true)
        .not("pdf_storage_path", "is", null)
        .order("updated_at", { ascending: false })
        .limit(6),
      admin
        .from("subject_note_topics")
        .select(
          "id, subject_id, note_unit_id, title, video_title, video_storage_path, updated_at, unit:subject_note_units(unit_number)"
        )
        .in("subject_id", purchasedSubjectIds)
        .eq("is_active", true)
        .eq("visibility", "published")
        .eq("video_status", "ready")
        .not("video_storage_path", "is", null)
        .order("updated_at", { ascending: false })
        .limit(6),
    ]);

    const derived: SubjectUpdateItem[] = [];

    if (!unitsRes.error && unitsRes.data) {
      for (const u of unitsRes.data) {
        const subj = subjectMap.get(String(u.subject_id));
        if (!subj || !u.pdf_storage_path) continue;
        derived.push({
          id: `unit-${u.id}`,
          subjectId: subj.id,
          subjectName: subj.name,
          subjectCode: subj.code,
          type: "notes",
          title: `${u.title} notes has been uploaded for your course`,
          href: buildUpdateHref(subj.id, "notes", Number(u.unit_number), null),
          createdAt: Date.parse(String(u.updated_at)) || nowMs,
        });
      }
    }

    if (!topicsRes.error && topicsRes.data) {
      for (const t of topicsRes.data) {
        const subj = subjectMap.get(String(t.subject_id));
        if (!subj || !t.video_storage_path) continue;
        const unitObj = Array.isArray(t.unit) ? t.unit[0] : t.unit;
        const unitNum =
          unitObj && typeof unitObj.unit_number === "number"
            ? unitObj.unit_number
            : null;
        const label =
          typeof t.video_title === "string" && t.video_title.trim().length > 0
            ? t.video_title.trim()
            : String(t.title ?? "New lecture");
        derived.push({
          id: `topic-${t.id}`,
          subjectId: subj.id,
          subjectName: subj.name,
          subjectCode: subj.code,
          type: "video",
          title: `${label} lecture has been uploaded for your course`,
          href: buildUpdateHref(subj.id, "video", unitNum, String(t.id)),
          createdAt: Date.parse(String(t.updated_at)) || nowMs,
        });
      }
    }

    derived.sort((a, b) => b.createdAt - a.createdAt);

    return {
      hasPurchasedBatch: true,
      hasSemesterBatch,
      purchasedSubjectIds,
      updates: derived.slice(0, 8),
    };
  } catch {
    return {
      hasPurchasedBatch: false,
      hasSemesterBatch: false,
      purchasedSubjectIds: [],
      updates: [],
    };
  }
}
