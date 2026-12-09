import type { Topic, VideoChapter } from "@/components/notes/UnitSection";
import {
  getStudentAcademicContext,
  type StudentAcademicContext,
} from "@/lib/academic/student-context";
import type { DrmMediaIntent } from "@/lib/notes/drm-ticket";
import { validateTopicVideoStoragePath } from "@/lib/notes/r2-storage";
import { isValidUuidLike } from "@/lib/security/crypto-edge";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import {
  createServerSupabaseClient,
  getAuthenticatedUser,
  type AuthenticatedStudent,
} from "@/lib/supabase/server";

export interface AuthorizedTopicRecord {
  id: string;
  note_unit_id: string;
  subject_id: string;
  topic_number: string;
  title: string;
  summary: string | null;
  is_important: boolean;
  sort_order: number;
  video_storage_bucket: string | null;
  video_storage_path: string | null;
  updated_at: string | null;
}

export interface AuthorizedTopicAccess {
  ok: true;
  user: AuthenticatedStudent;
  academicContext: StudentAcademicContext;
  topic: AuthorizedTopicRecord;
  unit: {
    id: string;
    subject_id: string;
    unit_number: number;
    title: string;
  };
  subject: {
    id: string;
    code: string;
    name: string;
  };
  universityShortName: string;
}

export type TopicAccessResult =
  | AuthorizedTopicAccess
  | {
      ok: false;
      status: 400 | 401 | 403 | 404 | 500;
      error: string;
    };

/**
 * Returns the privileged server client for reading protected `subject_note_topics`
 * (which are default-denied to `anon` and `authenticated` via Postgres RLS).
 * In local development only (before migration / when service role key is unset),
 * falls back to the user's SSR client.
 */
async function getContentReadClient() {
  const admin = createAdminSupabaseClient();
  if (admin) return admin;
  if (process.env.NODE_ENV === "production") {
    return null;
  }
  return createServerSupabaseClient();
}

function isPublishedTopicRow(row: Record<string, unknown>): boolean {
  return (
    row.visibility === undefined ||
    row.visibility === null ||
    row.visibility === "published"
  );
}

function isReadyVideoStatus(videoStatus: unknown): boolean {
  return (
    videoStatus === undefined ||
    videoStatus === null ||
    videoStatus === "ready"
  );
}

function isPlayableTopicVideoRow(
  row: Record<string, unknown>,
  scope?: { subjectCode?: string; unitNumber?: number }
): boolean {
  if (
    typeof row.video_storage_path !== "string" ||
    row.video_storage_path.trim().length === 0
  ) {
    return false;
  }
  if (!isReadyVideoStatus(row.video_status)) {
    return false;
  }
  if (scope?.subjectCode) {
    return validateTopicVideoStoragePath({
      storagePath: row.video_storage_path,
      subjectCode: scope.subjectCode,
      unitNumber: scope.unitNumber,
    }).valid;
  }
  return true;
}

function parseVideoChapters(raw: unknown): VideoChapter[] {
  if (!Array.isArray(raw)) return [];
  const parsed: VideoChapter[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const entry = item as Record<string, unknown>;
    const time = Number(entry.time_seconds);
    const title = typeof entry.title === "string" ? entry.title.trim() : "";
    if (Number.isFinite(time) && time >= 0 && title.length > 0) {
      parsed.push({ time_seconds: Math.floor(time), title });
    }
  }
  return parsed.sort((a, b) => a.time_seconds - b.time_seconds);
}

/**
 * Zero-Trust Single Authorization Seam for protected Topic Video streams.
 * (Study notes PDFs are served exclusively at the Chapter/Unit level via `authorizeStudentUnitAccess`.)
 * Enforces:
 * 1. Valid UUID format for `topicId` (blocks PostgREST filter injection).
 * 2. Verified, non-anonymous, non-disposable, single-device-locked student (`getAuthenticatedUser`).
 * 3. Completed onboarding (`getStudentAcademicContext`).
 * 4. Published active topic -> active unit -> active subject -> proven membership in `curriculum_subjects`
 *    for the student's exact `(university, course, semester_number, department)`.
 * 5. Single future payment-entitlement seam (`user_entitlements` check plugs right here).
 */
export async function authorizeStudentTopicAccess(params: {
  topicId: string;
  intent: DrmMediaIntent;
  expectedSubjectId?: string;
  expectedUnitId?: string;
}): Promise<TopicAccessResult> {
  const { topicId, intent, expectedSubjectId, expectedUnitId } = params;

  if (intent !== "video") {
    return {
      ok: false,
      status: 403,
      error: "Downloading study notes is permanently disabled on Qoncepto.",
    };
  }

  if (!isValidUuidLike(topicId)) {
    return { ok: false, status: 400, error: "Invalid topic identifier." };
  }

  if (expectedSubjectId && !isValidUuidLike(expectedSubjectId)) {
    return { ok: false, status: 400, error: "Invalid subject identifier." };
  }

  if (expectedUnitId && !isValidUuidLike(expectedUnitId)) {
    return { ok: false, status: 400, error: "Invalid unit identifier." };
  }

  const user = await getAuthenticatedUser();
  if (!user) {
    return {
      ok: false,
      status: 401,
      error:
        "You must be signed in to your Qoncepto student account on your active device to access this study material.",
    };
  }

  const academicContext = await getStudentAcademicContext(user.id);
  if (!academicContext) {
    return {
      ok: false,
      status: 403,
      error: "Please complete your academic onboarding before accessing notes.",
    };
  }

  const db = await getContentReadClient();
  if (!db) {
    return {
      ok: false,
      status: 500,
      error: "Content authorization service is unavailable.",
    };
  }

  const { data: topicRow, error: topicErr } = await db
    .from("subject_note_topics")
    .select("*")
    .eq("id", topicId)
    .eq("is_active", true)
    .maybeSingle<Record<string, unknown>>();

  if (topicErr || !topicRow || !isPublishedTopicRow(topicRow)) {
    return {
      ok: false,
      status: 404,
      error: "Requested topic was not found.",
    };
  }

  const noteUnitId = String(topicRow.note_unit_id ?? "");
  const { data: unitRow } = await db
    .from("subject_note_units")
    .select("id, subject_id, unit_number, title")
    .eq("id", noteUnitId)
    .eq("is_active", true)
    .maybeSingle();

  const resolvedSubjectId =
    (unitRow?.subject_id as string | undefined) ||
    (typeof topicRow.subject_id === "string" ? topicRow.subject_id : null);

  if (!unitRow || !resolvedSubjectId || !isValidUuidLike(resolvedSubjectId)) {
    return {
      ok: false,
      status: 404,
      error: "Requested topic unit was not found.",
    };
  }

  // Enforce strict topic -> unit -> subject integrity (prevents cross-subject video access)
  if (
    typeof topicRow.subject_id === "string" &&
    topicRow.subject_id !== unitRow.subject_id
  ) {
    return {
      ok: false,
      status: 403,
      error: "Access denied: Topic does not match its chapter's subject.",
    };
  }

  if (expectedUnitId && unitRow.id !== expectedUnitId) {
    return {
      ok: false,
      status: 403,
      error: "Access denied: Topic does not belong to the requested chapter.",
    };
  }

  if (expectedSubjectId && resolvedSubjectId !== expectedSubjectId) {
    return {
      ok: false,
      status: 403,
      error: "Access denied: Topic does not belong to the requested subject.",
    };
  }

  if (!isReadyVideoStatus(topicRow.video_status)) {
    return {
      ok: false,
      status: 404,
      error: "Video lecture is not ready for playback yet.",
    };
  }

  const { university, course, semester, department } = academicContext;

  // Prove the student's enrolled curriculum actually includes this subject
  const [subjectRes, curriculumRes] = await Promise.all([
    db
      .from("subjects")
      .select("id, code, name")
      .eq("id", resolvedSubjectId)
      .eq("is_active", true)
      .maybeSingle(),
    db
      .from("curriculum_subjects")
      .select("id")
      .eq("university_id", university.id)
      .eq("course_id", course.id)
      .eq("semester_number", semester.semester_number)
      .eq("subject_id", resolvedSubjectId)
      .eq("is_active", true)
      .or(`department_id.is.null,department_id.eq.${department.id}`)
      .limit(1)
      .maybeSingle(),
  ]);

  if (!subjectRes.data || !curriculumRes.data) {
    return {
      ok: false,
      status: 403,
      error:
        "Access denied: This study resource does not belong to your enrolled semester curriculum.",
    };
  }

  // Verify explicit video_storage_path strictly belongs to THIS subject's subject-code folder
  // (and chapter unit folder when present) so a subject can never open another subject's video path.
  const rawVideoPath =
    typeof topicRow.video_storage_path === "string"
      ? topicRow.video_storage_path.trim()
      : null;

  let validatedVideoPath: string | null = null;
  if (rawVideoPath) {
    const pathCheck = validateTopicVideoStoragePath({
      storagePath: rawVideoPath,
      subjectCode: subjectRes.data.code,
      unitNumber: unitRow.unit_number,
    });
    if (!pathCheck.valid || !pathCheck.normalizedPath) {
      return {
        ok: false,
        status: 403,
        error:
          pathCheck.reason ||
          "Access denied: Video storage path does not belong to this subject.",
      };
    }
    validatedVideoPath = pathCheck.normalizedPath;
  }

  // =========================================================================
  // FUTURE PAYMENT ENTITLEMENT SEAM (See security_hardening_spec.md §5):
  // When paid tiers launch, verify `user_entitlements` (status = 'active' AND
  // expires_at > now()) for `user.id` and `resolvedSubjectId` right here.
  // Because ALL PDF/Video/DRM routes flow through `authorizeStudentTopicAccess()`,
  // no client can bypass the paywall.
  // =========================================================================

  return {
    ok: true,
    user,
    academicContext,
    topic: {
      id: String(topicRow.id),
      note_unit_id: noteUnitId,
      subject_id: resolvedSubjectId,
      topic_number: String(topicRow.topic_number ?? ""),
      title: String(topicRow.title ?? ""),
      summary: typeof topicRow.summary === "string" ? topicRow.summary : null,
      is_important: Boolean(topicRow.is_important),
      sort_order: Number(topicRow.sort_order ?? 0),
      video_storage_bucket:
        typeof topicRow.video_storage_bucket === "string"
          ? topicRow.video_storage_bucket
          : null,
      video_storage_path: validatedVideoPath,
      updated_at:
        typeof topicRow.updated_at === "string" ? topicRow.updated_at : null,
    },
    unit: {
      id: unitRow.id,
      subject_id: unitRow.subject_id,
      unit_number: unitRow.unit_number,
      title: unitRow.title,
    },
    subject: {
      id: subjectRes.data.id,
      code: subjectRes.data.code,
      name: subjectRes.data.name,
    },
    universityShortName: university.short_name || university.name || "makaut",
  };
}

/**
 * Fetches safe public-metadata `Topic[]` DTOs for an already-authorized chapter unit.
 * Filters strictly to published topics and strips internal `video_storage_bucket` /
 * `video_storage_path` keys so raw R2 storage paths never appear in SSR RSC flight payloads.
 */
export async function getAuthorizedTopicsForUnit(
  unitId: string,
  options?: { subjectCode?: string; unitNumber?: number }
): Promise<Topic[]> {
  if (!isValidUuidLike(unitId)) return [];
  const db = await getContentReadClient();
  if (!db) {
    throw new Error("Content database service is unavailable.");
  }

  const { data: rows, error } = await db
    .from("subject_note_topics")
    .select("*")
    .eq("note_unit_id", unitId)
    .eq("is_active", true)
    .order("sort_order", { ascending: true })
    .returns<Record<string, unknown>[]>();

  if (error) {
    throw new Error(error.message);
  }

  // Filter published topics and map to a safe public DTO (never leaks R2 paths to client RSC)
  const publishedRows = (rows ?? []).filter(isPublishedTopicRow);
  const topicIds = publishedRows.map((r) => String(r.id));

  // Best-effort lookup of server-recorded video durations from `topic_video_durations`
  const durationByTopicId = new Map<string, number>();
  if (topicIds.length > 0) {
    try {
      const { data: durRows } = await db
        .from("topic_video_durations")
        .select("topic_id, duration_seconds")
        .in("topic_id", topicIds);
      for (const d of durRows ?? []) {
        const tid = String(d.topic_id ?? "");
        const secs = Number(d.duration_seconds ?? 0);
        if (tid && Number.isFinite(secs) && secs > 0) {
          durationByTopicId.set(tid, Math.floor(secs));
        }
      }
    } catch {
      // Ignore if durations table is not yet populated
    }
  }

  return publishedRows.map((row) => {
    const id = String(row.id);
    const teacherName =
      typeof row.teacher_name === "string" && row.teacher_name.trim().length > 0
        ? row.teacher_name.trim()
        : typeof row.instructor_name === "string" &&
            row.instructor_name.trim().length > 0
          ? row.instructor_name.trim()
          : null;

    return {
      id,
      note_unit_id: String(row.note_unit_id),
      topic_number: String(row.topic_number ?? ""),
      title: String(row.title ?? ""),
      summary: typeof row.summary === "string" ? row.summary : null,
      is_important: Boolean(row.is_important),
      sort_order: Number(row.sort_order ?? 0),
      start_page:
        typeof row.start_page === "number" && row.start_page >= 1
          ? Math.floor(row.start_page)
          : null,
      has_video: isPlayableTopicVideoRow(row, options),
      video_title:
        typeof row.video_title === "string" && row.video_title.trim().length > 0
          ? row.video_title.trim()
          : null,
      video_description:
        typeof row.video_description === "string" &&
        row.video_description.trim().length > 0
          ? row.video_description.trim()
          : null,
      video_thumbnail_url:
        typeof row.video_thumbnail_url === "string" &&
        row.video_thumbnail_url.trim().length > 0
          ? row.video_thumbnail_url.trim()
          : typeof row.thumbnail_url === "string" &&
              row.thumbnail_url.trim().length > 0
            ? row.thumbnail_url.trim()
            : null,
      video_chapters: parseVideoChapters(row.video_chapters),
      video_duration_seconds: durationByTopicId.get(id) ?? null,
      teacher_name: teacherName,
    };
  });
}

/**
 * Best-effort lookup of the assigned instructor/teacher name for a subject
 * (via `subjects.teacher_id` -> `studio_admins.full_name` or direct text columns if present).
 */
export async function getSubjectTeacherName(
  subjectId: string
): Promise<string | null> {
  if (!isValidUuidLike(subjectId)) return null;
  const db = await getContentReadClient();
  if (!db) return null;

  try {
    const { data: subjectRow } = await db
      .from("subjects")
      .select("*")
      .eq("id", subjectId)
      .maybeSingle<Record<string, unknown>>();

    if (!subjectRow) return null;

    if (
      typeof subjectRow.teacher_name === "string" &&
      subjectRow.teacher_name.trim().length > 0
    ) {
      return subjectRow.teacher_name.trim();
    }
    if (
      typeof subjectRow.instructor_name === "string" &&
      subjectRow.instructor_name.trim().length > 0
    ) {
      return subjectRow.instructor_name.trim();
    }

    const teacherId =
      typeof subjectRow.teacher_id === "string" ? subjectRow.teacher_id : null;
    if (teacherId && isValidUuidLike(teacherId)) {
      const { data: adminRow } = await db
        .from("studio_admins")
        .select("full_name")
        .eq("user_id", teacherId)
        .maybeSingle<{ full_name?: string | null }>();
      if (adminRow?.full_name && adminRow.full_name.trim().length > 0) {
        return adminRow.full_name.trim();
      }
    }
  } catch {
    // Gracefully fall back if optional columns/tables are absent
  }

  return null;
}

/**
 * Counts published, ready, subject-code-verified video lectures grouped by `note_unit_id`.
 * Never leaks raw R2 paths and excludes any topic whose `video_storage_path` does not
 * match this subject's own `subjectCode` directory.
 */
export async function getVideoCountsByUnitIds(
  units: Array<{ id: string; unit_number: number }>,
  subjectCode: string
): Promise<{
  countsByUnit: Record<string, number>;
  totalVideos: number;
  unitsWithVideos: number;
}> {
  const validUnits = units.filter((u) => isValidUuidLike(u.id));
  if (validUnits.length === 0) {
    return { countsByUnit: {}, totalVideos: 0, unitsWithVideos: 0 };
  }

  const db = await getContentReadClient();
  if (!db) {
    throw new Error("Content database service is unavailable.");
  }

  const unitNumberById = new Map<string, number>();
  for (const unit of validUnits) {
    unitNumberById.set(unit.id, unit.unit_number);
  }

  const validIds = validUnits.map((u) => u.id);
  const { data: rows, error } = await db
    .from("subject_note_topics")
    .select("*")
    .in("note_unit_id", validIds)
    .eq("is_active", true)
    .returns<Record<string, unknown>[]>();

  if (error) {
    throw new Error(error.message);
  }

  const countsByUnit: Record<string, number> = {};
  let totalVideos = 0;

  for (const row of rows ?? []) {
    if (!isPublishedTopicRow(row)) continue;
    const uid = String(row.note_unit_id ?? "");
    const unitNumber = unitNumberById.get(uid);
    if (
      !isPlayableTopicVideoRow(row, {
        subjectCode,
        unitNumber,
      })
    ) {
      continue;
    }
    countsByUnit[uid] = (countsByUnit[uid] ?? 0) + 1;
    totalVideos += 1;
  }

  const unitsWithVideos = Object.values(countsByUnit).filter(
    (count) => count > 0
  ).length;

  return { countsByUnit, totalVideos, unitsWithVideos };
}

/**
 * Returns published active topic counts grouped by `note_unit_id` via the server DAL
 * (safe even after `subject_note_topics` is default-denied to `authenticated`).
 */
export async function getTopicCountsByUnitIds(
  unitIds: string[]
): Promise<Record<string, number>> {
  const validIds = unitIds.filter((id) => isValidUuidLike(id));
  if (validIds.length === 0) return {};

  const db = await getContentReadClient();
  if (!db) {
    throw new Error("Content database service is unavailable.");
  }

  let rows: Record<string, unknown>[] | null = null;
  const primaryRes = await db
    .from("subject_note_topics")
    .select("note_unit_id, visibility")
    .in("note_unit_id", validIds)
    .eq("is_active", true)
    .returns<Record<string, unknown>[]>();

  if (primaryRes.error) {
    if (primaryRes.error.message.includes("visibility")) {
      const fallbackRes = await db
        .from("subject_note_topics")
        .select("note_unit_id")
        .in("note_unit_id", validIds)
        .eq("is_active", true)
        .returns<Record<string, unknown>[]>();
      if (fallbackRes.error) {
        throw new Error(fallbackRes.error.message);
      }
      rows = fallbackRes.data;
    } else {
      throw new Error(primaryRes.error.message);
    }
  } else {
    rows = primaryRes.data;
  }

  const counts: Record<string, number> = {};
  for (const row of rows ?? []) {
    if (!isPublishedTopicRow(row)) continue;
    const uid = String(row.note_unit_id);
    counts[uid] = (counts[uid] ?? 0) + 1;
  }
  return counts;
}

export interface AuthorizedUnitAccess {
  ok: true;
  user: AuthenticatedStudent;
  academicContext: StudentAcademicContext;
  unit: {
    id: string;
    subject_id: string;
    unit_number: number;
    title: string;
    pdf_storage_bucket: string | null;
    pdf_storage_path: string | null;
    updated_at: string | null;
  };
  subject: {
    id: string;
    code: string;
    name: string;
  };
  universityShortName: string;
}

export type UnitAccessResult =
  | AuthorizedUnitAccess
  | {
      ok: false;
      status: 400 | 401 | 403 | 404 | 500;
      error: string;
    };

/**
 * Zero-Trust Single Authorization Seam for combined Unit/Chapter PDFs.
 * Enforces valid UUID, verified single-device-locked student, onboarding completion,
 * and proven membership in `curriculum_subjects` for the student's active semester.
 */
export async function authorizeStudentUnitAccess(params: {
  unitId: string;
}): Promise<UnitAccessResult> {
  const { unitId } = params;

  if (!isValidUuidLike(unitId)) {
    return { ok: false, status: 400, error: "Invalid unit identifier." };
  }

  const user = await getAuthenticatedUser();
  if (!user) {
    return {
      ok: false,
      status: 401,
      error:
        "You must be signed in to your Qoncepto student account on your active device to access this study material.",
    };
  }

  const academicContext = await getStudentAcademicContext(user.id);
  if (!academicContext) {
    return {
      ok: false,
      status: 403,
      error: "Please complete your academic onboarding before accessing notes.",
    };
  }

  const db = await getContentReadClient();
  if (!db) {
    return {
      ok: false,
      status: 500,
      error: "Content authorization service is unavailable.",
    };
  }

  const { data: unitRow, error: unitErr } = await db
    .from("subject_note_units")
    .select("*")
    .eq("id", unitId)
    .eq("is_active", true)
    .maybeSingle<Record<string, unknown>>();

  if (unitErr || !unitRow) {
    return {
      ok: false,
      status: 404,
      error: "Requested chapter unit was not found.",
    };
  }

  const resolvedSubjectId =
    typeof unitRow.subject_id === "string" ? unitRow.subject_id : null;
  if (!resolvedSubjectId || !isValidUuidLike(resolvedSubjectId)) {
    return {
      ok: false,
      status: 404,
      error: "Requested unit subject was not found.",
    };
  }

  const { university, course, semester, department } = academicContext;

  const [subjectRes, curriculumRes] = await Promise.all([
    db
      .from("subjects")
      .select("id, code, name")
      .eq("id", resolvedSubjectId)
      .eq("is_active", true)
      .maybeSingle(),
    db
      .from("curriculum_subjects")
      .select("id")
      .eq("university_id", university.id)
      .eq("course_id", course.id)
      .eq("semester_number", semester.semester_number)
      .eq("subject_id", resolvedSubjectId)
      .eq("is_active", true)
      .or(`department_id.is.null,department_id.eq.${department.id}`)
      .limit(1)
      .maybeSingle(),
  ]);

  if (!subjectRes.data || !curriculumRes.data) {
    return {
      ok: false,
      status: 403,
      error:
        "Access denied: This study resource does not belong to your enrolled semester curriculum.",
    };
  }

  // FUTURE PAYMENT ENTITLEMENT SEAM (See security_hardening_spec.md §5):
  // Verify `user_entitlements` for `user.id` and `resolvedSubjectId` right here.

  return {
    ok: true,
    user,
    academicContext,
    unit: {
      id: String(unitRow.id),
      subject_id: resolvedSubjectId,
      unit_number: Number(unitRow.unit_number ?? 1),
      title: String(unitRow.title ?? "Chapter"),
      pdf_storage_bucket:
        typeof unitRow.pdf_storage_bucket === "string"
          ? unitRow.pdf_storage_bucket
          : null,
      pdf_storage_path:
        typeof unitRow.pdf_storage_path === "string"
          ? unitRow.pdf_storage_path
          : null,
      updated_at:
        typeof unitRow.updated_at === "string" ? unitRow.updated_at : null,
    },
    subject: {
      id: subjectRes.data.id,
      code: subjectRes.data.code,
      name: subjectRes.data.name,
    },
    universityShortName: university.short_name || university.name || "makaut",
  };
}
