import type { NoteUnit, Topic, VideoChapter } from "@/components/notes/UnitSection";
import { checkStudentSubjectEntitlement } from "@/lib/academic/entitlements";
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
  ppt_storage_bucket: string | null;
  ppt_storage_path: string | null;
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
 * Returns the privileged server client for reading protected `subject_note_units`
 * and `subject_video_paths` (default-denied to `anon` and `authenticated` via Postgres RLS).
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

  if (intent !== "video" && intent !== "ppt_view") {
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

  // Primary lookup: multi-part lecture/PPT in `public.topic_video_parts`
  let topicRow: Record<string, unknown> | null = null;
  let topicErr: { message: string } | null = null;

  const partLookup = await db
    .from("topic_video_parts")
    .select("*")
    .eq("id", topicId)
    .eq("is_active", true)
    .maybeSingle<Record<string, unknown>>();

  if (!partLookup.error && partLookup.data) {
    const partData = partLookup.data;
    const parentTopicId = String(partData.topic_id ?? "");
    const { data: parentTopic } = parentTopicId
      ? await db
          .from("subject_video_paths")
          .select("topic_number, title, summary, is_important")
          .eq("id", parentTopicId)
          .eq("is_active", true)
          .maybeSingle<Record<string, unknown>>()
      : { data: null };

    const partNum = Number(partData.part_number ?? 1);
    topicRow = {
      ...partData,
      topic_number: parentTopic
        ? `${String(parentTopic.topic_number ?? "")} · Part ${partNum}`
        : `Part ${partNum}`,
      title:
        typeof partData.title === "string" && partData.title.trim().length > 0
          ? partData.title
          : String(parentTopic?.title ?? `Part ${partNum}`),
      summary:
        typeof partData.description === "string"
          ? partData.description
          : typeof parentTopic?.summary === "string"
            ? parentTopic.summary
            : null,
      is_important: Boolean(parentTopic?.is_important),
    };
  } else {
    const legacyLookup = await db
      .from("subject_video_paths")
      .select("*")
      .eq("id", topicId)
      .eq("is_active", true)
      .maybeSingle<Record<string, unknown>>();
    topicRow = legacyLookup.data ?? null;
    topicErr = legacyLookup.error;
  }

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

  if (intent === "video" && !isReadyVideoStatus(topicRow.video_status)) {
    return {
      ok: false,
      status: 404,
      error: "Video lecture is not ready for playback yet.",
    };
  }

  const rawPptPath =
    typeof topicRow.ppt_storage_path === "string"
      ? topicRow.ppt_storage_path.trim()
      : null;

  if (
    intent === "ppt_view" &&
    (!isReadyVideoStatus(topicRow.ppt_status) || !rawPptPath)
  ) {
    return {
      ok: false,
      status: 404,
      error: "Teacher PPT is not published yet.",
    };
  }

  const { university } = academicContext;

  // Prove the subject is active AND covered by the student's active purchased course entitlement
  const [subjectRes, entitlementCheck] = await Promise.all([
    db
      .from("subjects")
      .select("id, code, name")
      .eq("id", resolvedSubjectId)
      .eq("is_active", true)
      .maybeSingle(),
    checkStudentSubjectEntitlement(user.id, resolvedSubjectId, academicContext),
  ]);

  if (!subjectRes.data || !entitlementCheck.allowed) {
    return {
      ok: false,
      status: 403,
      error:
        "Access denied: Purchase a course covering this subject in Explore Courses to unlock video lectures and teacher PPTs.",
    };
  }

  // Verify explicit video_storage_path strictly belongs to THIS subject's subject-code folder
  // (and chapter unit folder when present) so a subject can never open another subject's video path.
  const rawVideoPath =
    typeof topicRow.video_storage_path === "string"
      ? topicRow.video_storage_path.trim()
      : null;

  let validatedVideoPath: string | null = null;
  if (intent === "video" && rawVideoPath) {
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
      ppt_storage_bucket:
        typeof topicRow.ppt_storage_bucket === "string" &&
        topicRow.ppt_storage_bucket.trim().length > 0
          ? topicRow.ppt_storage_bucket.trim()
          : "teacher-ppt-bucket",
      ppt_storage_path: rawPptPath,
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
    .from("subject_video_paths")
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

  // When called by Videos/PPTs routes (`options?.subjectCode` provided), expand any topic
  // that has rows in `public.topic_video_parts` into ordered per-part entries.
  const partsByTopicId = new Map<string, Record<string, unknown>[]>();
  if (options?.subjectCode && topicIds.length > 0) {
    try {
      const { data: partRows, error: partsErr } = await db
        .from("topic_video_parts")
        .select("*")
        .eq("note_unit_id", unitId)
        .eq("is_active", true)
        .order("sort_order", { ascending: true })
        .order("part_number", { ascending: true })
        .returns<Record<string, unknown>[]>();

      if (!partsErr && partRows) {
        for (const p of partRows) {
          if (!isPublishedTopicRow(p)) continue;
          const parentId = String(p.topic_id ?? "");
          if (!parentId) continue;
          const list = partsByTopicId.get(parentId) ?? [];
          list.push(p);
          partsByTopicId.set(parentId, list);
        }
      }
    } catch {
      // Backward-compatible before `topic_video_parts` migration is applied
    }
  }

  const allDurationLookupIds = [
    ...topicIds,
    ...Array.from(partsByTopicId.values())
      .flat()
      .map((p) => String(p.id)),
  ];

  // Best-effort lookup of server-recorded video durations from `topic_video_durations`
  const durationByTopicId = new Map<string, number>();
  if (allDurationLookupIds.length > 0) {
    try {
      const { data: durRows } = await db
        .from("topic_video_durations")
        .select("topic_id, duration_seconds")
        .in("topic_id", allDurationLookupIds);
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

  const results: Topic[] = [];
  for (const row of publishedRows) {
    const id = String(row.id);
    const topicNumber = String(row.topic_number ?? "");
    const topicTitle = String(row.title ?? "");
    const teacherName =
      typeof row.teacher_name === "string" && row.teacher_name.trim().length > 0
        ? row.teacher_name.trim()
        : typeof row.instructor_name === "string" &&
            row.instructor_name.trim().length > 0
          ? row.instructor_name.trim()
          : null;

    const parts = partsByTopicId.get(id);
    if (parts && parts.length > 0) {
      for (const part of parts) {
        const partId = String(part.id);
        const partNumber = Number(part.part_number ?? 1);
        const partTitle =
          typeof part.title === "string" && part.title.trim().length > 0
            ? part.title.trim()
            : parts.length > 1
              ? `${topicTitle} — Part ${partNumber}`
              : topicTitle;
        const partDuration =
          typeof part.duration_seconds === "number" &&
          part.duration_seconds > 0
            ? Math.floor(part.duration_seconds)
            : durationByTopicId.get(partId) ?? null;

        results.push({
          id: partId,
          note_unit_id: String(row.note_unit_id),
          topic_number:
            parts.length > 1
              ? `${topicNumber} · Part ${partNumber}`
              : topicNumber,
          title: partTitle,
          summary:
            typeof part.description === "string" &&
            part.description.trim().length > 0
              ? part.description.trim()
              : typeof row.summary === "string"
                ? row.summary
                : null,
          is_important: Boolean(row.is_important),
          sort_order: Number(part.sort_order ?? partNumber),
          start_page:
            typeof row.start_page === "number" && row.start_page >= 1
              ? Math.floor(row.start_page)
              : null,
          has_video: isPlayableTopicVideoRow(part, options),
          has_ppt:
            typeof part.ppt_storage_path === "string" &&
            part.ppt_storage_path.trim().length > 0 &&
            (part.ppt_status === undefined ||
              part.ppt_status === null ||
              part.ppt_status === "ready"),
          video_title: partTitle,
          video_description:
            typeof part.description === "string" &&
            part.description.trim().length > 0
              ? part.description.trim()
              : null,
          video_thumbnail_url:
            typeof part.thumbnail_url === "string" &&
            part.thumbnail_url.trim().length > 0
              ? part.thumbnail_url.trim()
              : null,
          video_chapters: parseVideoChapters(part.video_chapters),
          video_duration_seconds: partDuration,
          teacher_name: teacherName,
        });
      }
      continue;
    }

    results.push({
      id,
      note_unit_id: String(row.note_unit_id),
      topic_number: topicNumber,
      title: topicTitle,
      summary: typeof row.summary === "string" ? row.summary : null,
      is_important: Boolean(row.is_important),
      sort_order: Number(row.sort_order ?? 0),
      start_page:
        typeof row.start_page === "number" && row.start_page >= 1
          ? Math.floor(row.start_page)
          : null,
      has_video: isPlayableTopicVideoRow(row, options),
      has_ppt:
        typeof row.ppt_storage_path === "string" &&
        row.ppt_storage_path.trim().length > 0 &&
        (row.ppt_status === undefined ||
          row.ppt_status === null ||
          row.ppt_status === "ready"),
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
    });
  }

  return results;
}

export interface AuthorizedSubjectMeta {
  id: string;
  code: string;
  name: string;
  slug: string;
  category: string | null;
  subject_type: string;
  description: string | null;
}

export type SubjectAccessMode = "free_library" | "paid_entitlement";

export interface AuthorizedSubjectWithUnits {
  subject: AuthorizedSubjectMeta;
  units: NoteUnit[];
  semesterNumber: number;
}

/**
 * Zero-Trust server DAL loader for a subject and its active chapter units.
 * - `free_library`: allows any active subject across all semesters/departments of the
 *   student's university & degree (used ONLY for Free Semester Notes).
 * - `paid_entitlement` (default): enforces an active purchased entitlement in
 *   `public.user_entitlements` covering this subject.
 */
export async function getAuthorizedSubjectWithUnits(
  subjectId: string,
  context: StudentAcademicContext,
  options?: { accessMode?: SubjectAccessMode }
): Promise<AuthorizedSubjectWithUnits | null> {
  if (!isValidUuidLike(subjectId)) return null;

  const db = await getContentReadClient();
  if (!db) {
    throw new Error("Content database service is unavailable.");
  }

  const accessMode: SubjectAccessMode = options?.accessMode ?? "paid_entitlement";
  const { university, course, semester } = context;

  const [subjectRes, accessResult, unitsRes] = await Promise.all([
    db
      .from("subjects")
      .select("id, code, name, slug, category, subject_type, description")
      .eq("id", subjectId)
      .eq("is_active", true)
      .maybeSingle<AuthorizedSubjectMeta>(),
    accessMode === "free_library"
      ? db
          .from("curriculum_subjects")
          .select("semester_number")
          .eq("university_id", university.id)
          .eq("course_id", course.id)
          .eq("subject_id", subjectId)
          .eq("is_active", true)
          .order("semester_number", { ascending: true })
          .limit(1)
          .maybeSingle()
          .then((res) => {
            if (res.error) throw new Error(res.error.message);
            return {
              allowed: Boolean(res.data),
              semesterNumber:
                typeof res.data?.semester_number === "number"
                  ? res.data.semester_number
                  : semester.semester_number,
            };
          })
      : checkStudentSubjectEntitlement(context.userId, subjectId, context),
    db
      .from("subject_note_units")
      .select("*")
      .eq("subject_id", subjectId)
      .eq("is_active", true)
      .order("sort_order", { ascending: true })
      .order("unit_number", { ascending: true })
      .returns<Record<string, unknown>[]>(),
  ]);

  if (subjectRes.error) throw new Error(subjectRes.error.message);
  if (unitsRes.error) throw new Error(unitsRes.error.message);

  if (!subjectRes.data || !accessResult.allowed) return null;

  const units: NoteUnit[] = (unitsRes.data ?? []).map((row) => {
    const heroThumbCandidate =
      row.playlist_thumbnail_url ??
      row.hero_thumbnail_url ??
      row.video_thumbnail_url ??
      row.thumbnail_url ??
      row.cover_image_url;
    const thumbnailUrl =
      typeof heroThumbCandidate === "string" &&
      heroThumbCandidate.trim().length > 0
        ? heroThumbCandidate.trim()
        : null;

    return {
      id: String(row.id),
      unit_number: Number(row.unit_number ?? 1),
      title: String(row.title ?? ""),
      syllabus_text:
        typeof row.syllabus_text === "string" ? row.syllabus_text : null,
      important_topics: Array.isArray(row.important_topics)
        ? (row.important_topics as string[])
        : null,
      has_pdf:
        typeof row.pdf_storage_path === "string" &&
        row.pdf_storage_path.trim().length > 0,
      has_short_notes:
        typeof row.short_notes_storage_path === "string" &&
        row.short_notes_storage_path.trim().length > 0,
      thumbnail_url: thumbnailUrl,
    };
  });

  return {
    subject: subjectRes.data,
    units,
    semesterNumber: accessResult.semesterNumber ?? semester.semester_number,
  };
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
  const [legacyRes, partsRes] = await Promise.all([
    db
      .from("subject_video_paths")
      .select("*")
      .in("note_unit_id", validIds)
      .eq("is_active", true)
      .returns<Record<string, unknown>[]>(),
    db
      .from("topic_video_parts")
      .select("*")
      .in("note_unit_id", validIds)
      .eq("is_active", true)
      .returns<Record<string, unknown>[]>(),
  ]);

  if (legacyRes.error) {
    throw new Error(legacyRes.error.message);
  }

  const countsByUnit: Record<string, number> = {};
  let totalVideos = 0;
  const topicsWithParts = new Set<string>();

  if (!partsRes.error && partsRes.data) {
    for (const part of partsRes.data) {
      if (!isPublishedTopicRow(part)) continue;
      if (typeof part.topic_id === "string") {
        topicsWithParts.add(part.topic_id);
      }
      const uid = String(part.note_unit_id ?? "");
      const unitNumber = unitNumberById.get(uid);
      if (!isPlayableTopicVideoRow(part, { subjectCode, unitNumber })) {
        continue;
      }
      countsByUnit[uid] = (countsByUnit[uid] ?? 0) + 1;
      totalVideos += 1;
    }
  }

  for (const row of legacyRes.data ?? []) {
    if (topicsWithParts.has(String(row.id ?? ""))) continue;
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
 * (safe even after `subject_video_paths` is default-denied to `authenticated`).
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

  const { data: rows, error } = await db
    .from("subject_video_paths")
    .select("note_unit_id, visibility")
    .in("note_unit_id", validIds)
    .eq("is_active", true)
    .returns<Record<string, unknown>[]>();

  if (error) {
    throw new Error(error.message);
  }

  const counts: Record<string, number> = {};
  for (const row of rows ?? []) {
    if (!isPublishedTopicRow(row)) continue;
    const uid = String(row.note_unit_id);
    counts[uid] = (counts[uid] ?? 0) + 1;
  }
  return counts;
}

/**
 * Counts published, active, ready Teacher PPT slides grouped by `note_unit_id`.
 * Never leaks raw R2 paths.
 */
export async function getPptCountsByUnitIds(
  unitIds: string[]
): Promise<Record<string, number>> {
  const validIds = unitIds.filter((id) => isValidUuidLike(id));
  if (validIds.length === 0) return {};

  const db = await getContentReadClient();
  if (!db) {
    throw new Error("Content database service is unavailable.");
  }

  const [legacyRes, partsRes] = await Promise.all([
    db
      .from("subject_video_paths")
      .select("id, note_unit_id, visibility, ppt_status, ppt_storage_path")
      .in("note_unit_id", validIds)
      .eq("is_active", true)
      .not("ppt_storage_path", "is", null)
      .returns<Record<string, unknown>[]>(),
    db
      .from("topic_video_parts")
      .select("topic_id, note_unit_id, visibility, ppt_status, ppt_storage_path")
      .in("note_unit_id", validIds)
      .eq("is_active", true)
      .not("ppt_storage_path", "is", null)
      .returns<Record<string, unknown>[]>(),
  ]);

  if (legacyRes.error) {
    throw new Error(legacyRes.error.message);
  }

  const counts: Record<string, number> = {};
  const topicsWithPartPpts = new Set<string>();

  if (!partsRes.error && partsRes.data) {
    for (const part of partsRes.data) {
      if (!isPublishedTopicRow(part)) continue;
      if (!isReadyVideoStatus(part.ppt_status)) continue;
      const rawPath =
        typeof part.ppt_storage_path === "string"
          ? part.ppt_storage_path.trim()
          : "";
      if (!rawPath) continue;
      if (typeof part.topic_id === "string") {
        topicsWithPartPpts.add(part.topic_id);
      }
      const uid = String(part.note_unit_id);
      counts[uid] = (counts[uid] ?? 0) + 1;
    }
  }

  for (const row of legacyRes.data ?? []) {
    if (topicsWithPartPpts.has(String(row.id ?? ""))) continue;
    if (!isPublishedTopicRow(row)) continue;
    if (!isReadyVideoStatus(row.ppt_status)) continue;
    const rawPath =
      typeof row.ppt_storage_path === "string"
        ? row.ppt_storage_path.trim()
        : "";
    if (!rawPath) continue;
    const uid = String(row.note_unit_id);
    counts[uid] = (counts[uid] ?? 0) + 1;
  }
  return counts;
}

export interface AuthorizedPyqItem {
  id: string;
  exam_year: number;
  title: string;
  page_count: number | null;
}

/**
 * Returns uploaded, active year-wise PYQ papers for an enrolled subject
 * (never leaks raw R2 `storage_path` / `storage_bucket`).
 */
export async function getAuthorizedPyqsForSubject(
  subjectId: string,
  context: StudentAcademicContext
): Promise<{ subject: AuthorizedSubjectMeta; pyqs: AuthorizedPyqItem[] } | null> {
  if (!isValidUuidLike(subjectId)) return null;

  const db = await getContentReadClient();
  if (!db) {
    throw new Error("Content database service is unavailable.");
  }

  const { university, course } = context;

  // PYQs are part of the Free Library across all semesters & departments of the student's degree
  const [subjectRes, accessRes, pyqsRes] = await Promise.all([
    db
      .from("subjects")
      .select("id, code, name, slug, category, subject_type, description")
      .eq("id", subjectId)
      .eq("is_active", true)
      .maybeSingle<AuthorizedSubjectMeta>(),
    db
      .from("curriculum_subjects")
      .select("id")
      .eq("university_id", university.id)
      .eq("course_id", course.id)
      .eq("subject_id", subjectId)
      .eq("is_active", true)
      .limit(1)
      .maybeSingle(),
    db
      .from("subject_pyqs")
      .select("id, exam_year, title, page_count, storage_path")
      .eq("subject_id", subjectId)
      .eq("is_active", true)
      .not("storage_path", "is", null)
      .order("exam_year", { ascending: false })
      .order("sort_order", { ascending: true })
      .returns<Record<string, unknown>[]>(),
  ]);

  if (subjectRes.error) throw new Error(subjectRes.error.message);
  if (accessRes.error) throw new Error(accessRes.error.message);
  if (pyqsRes.error) throw new Error(pyqsRes.error.message);

  if (!subjectRes.data || !accessRes.data) return null;

  const pyqs: AuthorizedPyqItem[] = [];
  for (const row of pyqsRes.data ?? []) {
    const rawPath =
      typeof row.storage_path === "string" ? row.storage_path.trim() : "";
    if (!rawPath) continue;
    pyqs.push({
      id: String(row.id),
      exam_year: Number(row.exam_year),
      title: String(row.title ?? `${row.exam_year} Question Paper`),
      page_count:
        typeof row.page_count === "number" && row.page_count >= 1
          ? Math.floor(row.page_count)
          : null,
    });
  }

  return { subject: subjectRes.data, pyqs };
}

export interface AuthorizedPyqAccess {
  ok: true;
  user: AuthenticatedStudent;
  academicContext: StudentAcademicContext;
  pyq: {
    id: string;
    subject_id: string;
    exam_year: number;
    title: string;
    storage_bucket: string;
    storage_path: string;
    updated_at: string | null;
  };
  subject: {
    id: string;
    code: string;
    name: string;
  };
}

export type PyqAccessResult =
  | AuthorizedPyqAccess
  | {
      ok: false;
      status: 400 | 401 | 403 | 404 | 500;
      error: string;
    };

/**
 * Zero-Trust Single Authorization Seam for protected PYQ multi-page PDFs.
 */
export async function authorizeStudentPyqAccess(params: {
  pyqId: string;
}): Promise<PyqAccessResult> {
  const { pyqId } = params;
  if (!isValidUuidLike(pyqId)) {
    return { ok: false, status: 400, error: "Invalid PYQ identifier." };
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
      error: "Please complete your academic onboarding before accessing PYQs.",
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

  const { data: pyqRow, error: pyqErr } = await db
    .from("subject_pyqs")
    .select("*")
    .eq("id", pyqId)
    .eq("is_active", true)
    .maybeSingle<Record<string, unknown>>();

  const rawStoragePath =
    typeof pyqRow?.storage_path === "string" ? pyqRow.storage_path.trim() : "";

  if (pyqErr || !pyqRow || !rawStoragePath) {
    return {
      ok: false,
      status: 404,
      error: "Requested PYQ paper is not available yet.",
    };
  }

  const resolvedSubjectId =
    typeof pyqRow.subject_id === "string" ? pyqRow.subject_id : null;
  if (!resolvedSubjectId || !isValidUuidLike(resolvedSubjectId)) {
    return {
      ok: false,
      status: 404,
      error: "Requested PYQ subject was not found.",
    };
  }

  const { university, course } = academicContext;
  // PYQs are Free Library across all semesters & departments of the student's university & degree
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
      .eq("subject_id", resolvedSubjectId)
      .eq("is_active", true)
      .limit(1)
      .maybeSingle(),
  ]);

  if (!subjectRes.data || !curriculumRes.data) {
    return {
      ok: false,
      status: 403,
      error:
        "Access denied: This PYQ paper does not belong to your university library.",
    };
  }

  return {
    ok: true,
    user,
    academicContext,
    pyq: {
      id: String(pyqRow.id),
      subject_id: resolvedSubjectId,
      exam_year: Number(pyqRow.exam_year),
      title: String(pyqRow.title ?? `${pyqRow.exam_year} Question Paper`),
      storage_bucket:
        typeof pyqRow.storage_bucket === "string" &&
        pyqRow.storage_bucket.trim().length > 0
          ? pyqRow.storage_bucket.trim()
          : "pyq-bucket",
      storage_path: rawStoragePath,
      updated_at:
        typeof pyqRow.updated_at === "string" ? pyqRow.updated_at : null,
    },
    subject: {
      id: subjectRes.data.id,
      code: subjectRes.data.code,
      name: subjectRes.data.name,
    },
  };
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
    short_notes_storage_bucket: string | null;
    short_notes_storage_path: string | null;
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
 * - `free_library`: allows Free Semester Notes across all semesters/departments of the student's degree.
 * - `paid_entitlement` (default): requires an active purchased entitlement (e.g. for Short Notes).
 */
export async function authorizeStudentUnitAccess(params: {
  unitId: string;
  accessMode?: SubjectAccessMode;
}): Promise<UnitAccessResult> {
  const { unitId, accessMode = "paid_entitlement" } = params;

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

  const { university, course } = academicContext;

  const [subjectRes, accessAllowed] = await Promise.all([
    db
      .from("subjects")
      .select("id, code, name")
      .eq("id", resolvedSubjectId)
      .eq("is_active", true)
      .maybeSingle(),
    accessMode === "free_library"
      ? db
          .from("curriculum_subjects")
          .select("id")
          .eq("university_id", university.id)
          .eq("course_id", course.id)
          .eq("subject_id", resolvedSubjectId)
          .eq("is_active", true)
          .limit(1)
          .maybeSingle()
          .then((res) => Boolean(res.data))
      : checkStudentSubjectEntitlement(
          user.id,
          resolvedSubjectId,
          academicContext
        ).then((res) => res.allowed),
  ]);

  if (!subjectRes.data || !accessAllowed) {
    return {
      ok: false,
      status: 403,
      error:
        accessMode === "free_library"
          ? "Access denied: This study resource does not belong to your university library."
          : "Access denied: Purchase a course covering this subject in Explore Courses to unlock short notes.",
    };
  }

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
      short_notes_storage_bucket:
        typeof unitRow.short_notes_storage_bucket === "string"
          ? unitRow.short_notes_storage_bucket
          : null,
      short_notes_storage_path:
        typeof unitRow.short_notes_storage_path === "string"
          ? unitRow.short_notes_storage_path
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
