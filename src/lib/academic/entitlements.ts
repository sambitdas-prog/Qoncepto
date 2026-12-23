import { cache } from "react";
import type {
  CurriculumSubject,
  StudentAcademicContext,
} from "@/lib/academic/student-context";
import { isValidUuidLike } from "@/lib/security/crypto-edge";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export interface ScopedEntitlementRecord {
  planCode: string | null;
  semesterNumber: number | null;
  semesterNumbers: number[];
  subjectId: string | null;
  universityId: string | null;
  courseId: string | null;
  departmentId: string | null;
}

export interface StudentEntitlementsSummary {
  /** Deduplicated sorted semester numbers (1-8) covered for the student's current academic scope */
  purchasedSemesters: number[];
  /** Deduplicated subject IDs covered by direct single-subject entitlements */
  directSubjectIds: string[];
  /** Active purchased plan codes matching the student's current academic scope */
  activePlanCodes: string[];
  /** Raw active scoped entitlement records for fine-grained curriculum matching */
  records: ScopedEntitlementRecord[];
  /** True when the student owns at least one active scoped entitlement */
  hasAnyPurchase: boolean;
}

interface RawEntitlementRow {
  plan_code: string | null;
  semester_number: number | null;
  semester_numbers: number[] | null;
  subject_id: string | null;
  university_id: string | null;
  course_id: string | null;
  department_id: string | null;
  starts_at: string | null;
  expires_at: string | null;
}

const EMPTY_ENTITLEMENTS: StudentEntitlementsSummary = {
  purchasedSemesters: [],
  directSubjectIds: [],
  activePlanCodes: [],
  records: [],
  hasAnyPurchase: false,
};

function entitlementMatchesContext(
  rec: ScopedEntitlementRecord,
  context?: StudentAcademicContext
): boolean {
  if (!context) return true;
  if (rec.universityId && rec.universityId !== context.university.id) {
    return false;
  }
  if (rec.courseId && rec.courseId !== context.course.id) {
    return false;
  }
  // If pinned to a department (Sem 3-8 purchases), prevent department-hopping exploit
  if (rec.departmentId && rec.departmentId !== context.department.id) {
    return false;
  }
  return true;
}

function entitlementCoversCurriculumRow(
  rec: ScopedEntitlementRecord,
  row: {
    subjectId: string;
    semesterNumber: number;
    departmentId: string | null;
    universityId: string;
    courseId: string;
  }
): boolean {
  if (rec.universityId && rec.universityId !== row.universityId) return false;
  if (rec.courseId && rec.courseId !== row.courseId) return false;
  if (
    rec.departmentId &&
    row.departmentId &&
    rec.departmentId !== row.departmentId
  ) {
    return false;
  }

  if (rec.subjectId && rec.subjectId === row.subjectId) return true;
  if (rec.semesterNumber !== null && rec.semesterNumber === row.semesterNumber) {
    return true;
  }
  return rec.semesterNumbers.includes(row.semesterNumber);
}

const fetchRawActiveEntitlements = cache(async function fetchRawActiveEntitlements(
  userId: string
): Promise<ScopedEntitlementRecord[]> {
  if (!userId) return [];

  try {
    const db =
      createAdminSupabaseClient() ?? (await createServerSupabaseClient());

    const { data: rows, error } = await db
      .from("user_entitlements")
      .select(
        "plan_code, semester_number, semester_numbers, subject_id, university_id, course_id, department_id, starts_at, expires_at"
      )
      .eq("user_id", userId)
      .eq("status", "active");

    if (error || !rows || rows.length === 0) {
      return [];
    }

    const nowMs = Date.now();
    const active: ScopedEntitlementRecord[] = [];

    for (const row of rows as RawEntitlementRow[]) {
      const startsOk = !row.starts_at || Date.parse(row.starts_at) <= nowMs;
      const expiresOk = !row.expires_at || Date.parse(row.expires_at) > nowMs;
      if (!startsOk || !expiresOk) continue;

      const sems = Array.isArray(row.semester_numbers)
        ? row.semester_numbers
            .map((n) => Number(n))
            .filter((n) => Number.isInteger(n) && n >= 1 && n <= 8)
        : [];
      const singleSem =
        typeof row.semester_number === "number" &&
        row.semester_number >= 1 &&
        row.semester_number <= 8
          ? row.semester_number
          : null;

      active.push({
        planCode:
          row.plan_code && row.plan_code.trim().length > 0
            ? row.plan_code.trim()
            : null,
        semesterNumber: singleSem,
        semesterNumbers: sems,
        subjectId:
          typeof row.subject_id === "string" && row.subject_id.length > 0
            ? row.subject_id
            : null,
        universityId: row.university_id ?? null,
        courseId: row.course_id ?? null,
        departmentId: row.department_id ?? null,
      });
    }

    return active;
  } catch {
    return [];
  }
});

/**
 * Fetches active, non-expired entitlements scoped to the student's academic
 * context (enforcing university, degree, and pinned department match so
 * switching departments cannot unlock another department's paid courses).
 */
export async function getStudentActiveEntitlements(
  userId: string,
  context?: StudentAcademicContext
): Promise<StudentEntitlementsSummary> {
  const allActive = await fetchRawActiveEntitlements(userId);
  if (allActive.length === 0) return EMPTY_ENTITLEMENTS;

  const scoped = allActive.filter((rec) =>
    entitlementMatchesContext(rec, context)
  );
  if (scoped.length === 0) return EMPTY_ENTITLEMENTS;

  const semSet = new Set<number>();
  const subjectSet = new Set<string>();
  const planSet = new Set<string>();

  for (const rec of scoped) {
    if (rec.planCode) planSet.add(rec.planCode);
    if (rec.semesterNumber !== null) semSet.add(rec.semesterNumber);
    for (const s of rec.semesterNumbers) semSet.add(s);
    if (rec.subjectId) subjectSet.add(rec.subjectId);
  }

  const purchasedSemesters = Array.from(semSet).sort((a, b) => a - b);
  const directSubjectIds = Array.from(subjectSet);
  const activePlanCodes = Array.from(planSet);

  return {
    purchasedSemesters,
    directSubjectIds,
    activePlanCodes,
    records: scoped,
    hasAnyPurchase:
      purchasedSemesters.length > 0 || directSubjectIds.length > 0,
  };
}

/**
 * Resolves all active curriculum subjects unlocked by the student's purchased
 * semester, full-year, or direct subject entitlements within their pinned scope.
 */
export const getPurchasedCurriculumSubjects = cache(
  async function getPurchasedCurriculumSubjects(
    userId: string,
    context: StudentAcademicContext
  ): Promise<{
    subjects: CurriculumSubject[];
    entitlements: StudentEntitlementsSummary;
  }> {
    const entitlements = await getStudentActiveEntitlements(userId, context);
    if (!entitlements.hasAnyPurchase) {
      return { subjects: [], entitlements };
    }

    const db =
      createAdminSupabaseClient() ?? (await createServerSupabaseClient());

    const { university, course, department } = context;

    const { data: curriculumRows, error } = await db
      .from("curriculum_subjects")
      .select(
        `
        semester_number,
        department_id,
        subject:subjects (
          id,
          code,
          name,
          slug,
          category,
          subject_type,
          description,
          is_active
        )
      `
      )
      .eq("university_id", university.id)
      .eq("course_id", course.id)
      .eq("is_active", true)
      .or(`department_id.is.null,department_id.eq.${department.id}`);

    if (error || !curriculumRows || curriculumRows.length === 0) {
      return { subjects: [], entitlements };
    }

    const subjectMap = new Map<string, CurriculumSubject>();
    for (const row of curriculumRows) {
      const semNum = Number(row.semester_number);
      const rawSubject = Array.isArray(row.subject)
        ? row.subject[0]
        : row.subject;
      if (!rawSubject || rawSubject.is_active === false) continue;

      const unlocked = entitlements.records.some((rec) =>
        entitlementCoversCurriculumRow(rec, {
          subjectId: rawSubject.id,
          semesterNumber: semNum,
          departmentId: row.department_id ?? null,
          universityId: university.id,
          courseId: course.id,
        })
      );
      if (!unlocked) continue;

      if (!subjectMap.has(rawSubject.id)) {
        subjectMap.set(rawSubject.id, {
          id: rawSubject.id,
          code: rawSubject.code,
          name: rawSubject.name,
          slug: rawSubject.slug,
          category: rawSubject.category ?? null,
          subject_type: rawSubject.subject_type,
          description: rawSubject.description ?? null,
          noteUnitsCount: 0,
          semesterNumber: Number.isFinite(semNum) ? semNum : undefined,
        });
      }
    }

    const subjects = Array.from(subjectMap.values()).sort((a, b) => {
      const semA = a.semesterNumber ?? 99;
      const semB = b.semesterNumber ?? 99;
      return semA !== semB ? semA - semB : a.code.localeCompare(b.code);
    });

    const subjectIds = subjects.map((s) => s.id);
    if (subjectIds.length > 0) {
      const { data: noteRows } = await db
        .from("subject_note_units")
        .select("subject_id")
        .in("subject_id", subjectIds)
        .eq("is_active", true);

      const unitCounts = new Map<string, number>();
      for (const row of noteRows ?? []) {
        unitCounts.set(row.subject_id, (unitCounts.get(row.subject_id) ?? 0) + 1);
      }

      for (const subject of subjects) {
        subject.noteUnitsCount = unitCounts.get(subject.id) ?? 0;
      }
    }

    return { subjects, entitlements };
  }
);

/**
 * Single server-authoritative check verifying whether a student has an active
 * scoped entitlement covering a given `subjectId` within their curriculum.
 */
export async function checkStudentSubjectEntitlement(
  userId: string,
  subjectId: string,
  context: StudentAcademicContext
): Promise<{ allowed: boolean; semesterNumber: number | null }> {
  if (!userId || !isValidUuidLike(subjectId)) {
    return { allowed: false, semesterNumber: null };
  }

  const entitlements = await getStudentActiveEntitlements(userId, context);
  if (!entitlements.hasAnyPurchase) {
    return { allowed: false, semesterNumber: null };
  }

  const db =
    createAdminSupabaseClient() ?? (await createServerSupabaseClient());

  const { data: rows, error } = await db
    .from("curriculum_subjects")
    .select("semester_number, department_id")
    .eq("university_id", context.university.id)
    .eq("course_id", context.course.id)
    .eq("subject_id", subjectId)
    .eq("is_active", true)
    .or(`department_id.is.null,department_id.eq.${context.department.id}`);

  if (error || !rows || rows.length === 0) {
    return { allowed: false, semesterNumber: null };
  }

  for (const row of rows) {
    const semNum = Number(row.semester_number);
    const allowed = entitlements.records.some((rec) =>
      entitlementCoversCurriculumRow(rec, {
        subjectId,
        semesterNumber: semNum,
        departmentId: row.department_id ?? null,
        universityId: context.university.id,
        courseId: context.course.id,
      })
    );
    if (allowed) {
      return {
        allowed: true,
        semesterNumber: Number.isFinite(semNum) ? semNum : null,
      };
    }
  }

  return { allowed: false, semesterNumber: null };
}
