import { cache } from "react";
import { getStudentActiveEntitlements } from "@/lib/academic/entitlements";
import type { StudentAcademicContext } from "@/lib/academic/student-context";
import { getTrustedOriginFromUrl } from "@/lib/security/crypto-edge";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";

/**
 * Validates public course thumbnail URLs: requires HTTPS (never `http:`, `javascript:`,
 * `data:`, or whitespace) and optionally pins to `NEXT_PUBLIC_COURSE_THUMBNAILS_ORIGIN`.
 */
export function sanitizeCourseThumbnailUrl(
  rawUrl: string | null | undefined,
  allowedOrigin?: string | null
): string | null {
  if (!rawUrl || typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 1024 || /\s/.test(trimmed)) return null;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return null;
    if (parsed.username || parsed.password) return null;

    const pinnedOrigin = getTrustedOriginFromUrl(
      allowedOrigin ?? process.env.NEXT_PUBLIC_COURSE_THUMBNAILS_ORIGIN
    );
    if (pinnedOrigin && parsed.origin !== pinnedOrigin) {
      return null;
    }

    return parsed.toString();
  } catch {
    return null;
  }
}

export interface CourseIncludedSubject {
  id: string;
  code: string;
  name: string;
  semesterNumber: number;
}

export interface ExploreCourseItem {
  id: string;
  planCode: string;
  planType: "semester" | "year";
  title: string;
  subtitle: string | null;
  description: string | null;
  academicYear: number;
  semesterNumber: number | null;
  semesterNumbers: number[];
  priceInr: number | null;
  originalPriceInr: number | null;
  validityMonths: number;
  thumbnailUrl: string | null;
  features: string[];
  badgeText: string | null;
  departmentLabel: string | null;
  subjects: CourseIncludedSubject[];
  isRecommended: boolean;
  isPurchased: boolean;
  ownedSemesters: number[];
}

interface CatalogRow {
  id: string;
  department_id: string | null;
  plan_code: string;
  plan_type: string;
  title: string;
  subtitle: string | null;
  description: string | null;
  academic_year: number;
  semester_number: number | null;
  semester_numbers: number[] | null;
  price_inr: number | null;
  original_price_inr: number | null;
  validity_months: number;
  thumbnail_url: string | null;
  features: string[] | null;
  badge_text: string | null;
  sort_order: number;
}

/**
 * Loads all active semester and year courses for the student's university & degree,
 * attaching department-resolved subjects, recommendation flags, and ownership status.
 */
export const getExploreCoursesCatalog = cache(
  async function getExploreCoursesCatalog(
    context: StudentAcademicContext
  ): Promise<ExploreCourseItem[]> {
    const db =
      createAdminSupabaseClient() ?? (await createServerSupabaseClient());

    const { university, course, department, semester } = context;
    const studentSemester = semester.semester_number;
    const studentAcademicYear = Math.ceil(studentSemester / 2);

    const [catalogRes, curriculumRes, entitlements] = await Promise.all([
      db
        .from("course_catalog")
        .select(
          "id, department_id, plan_code, plan_type, title, subtitle, description, academic_year, semester_number, semester_numbers, price_inr, original_price_inr, validity_months, thumbnail_url, features, badge_text, sort_order"
        )
        .eq("university_id", university.id)
        .eq("course_id", course.id)
        .eq("is_active", true)
        .or(`department_id.is.null,department_id.eq.${department.id}`)
        .order("sort_order", { ascending: true }),
      db
        .from("curriculum_subjects")
        .select(
          `
          semester_number,
          subject:subjects (
            id,
            code,
            name,
            is_active
          )
        `
        )
        .eq("university_id", university.id)
        .eq("course_id", course.id)
        .eq("is_active", true)
        .or(`department_id.is.null,department_id.eq.${department.id}`),
      getStudentActiveEntitlements(context.userId, context),
    ]);

    if (catalogRes.error || !catalogRes.data) {
      return [];
    }

    // Group subjects by semester_number (deduplicated by subject ID)
    const subjectsBySemester = new Map<number, Map<string, CourseIncludedSubject>>();
    for (const row of curriculumRes.data ?? []) {
      const semNum = Number(row.semester_number);
      const rawSubject = Array.isArray(row.subject)
        ? row.subject[0]
        : row.subject;
      if (!rawSubject || rawSubject.is_active === false || !Number.isFinite(semNum)) continue;

      let semMap = subjectsBySemester.get(semNum);
      if (!semMap) {
        semMap = new Map();
        subjectsBySemester.set(semNum, semMap);
      }
      semMap.set(rawSubject.id, {
        id: rawSubject.id,
        code: rawSubject.code,
        name: rawSubject.name,
        semesterNumber: semNum,
      });
    }

    // Deduplicate by plan_code, preferring a department-specific override if present
    const resolvedRows = new Map<string, CatalogRow>();
    for (const row of catalogRes.data as CatalogRow[]) {
      const existing = resolvedRows.get(row.plan_code);
      if (!existing || (row.department_id && !existing.department_id)) {
        resolvedRows.set(row.plan_code, row);
      }
    }

    const purchasedSemSet = new Set(entitlements.purchasedSemesters);
    const activePlanSet = new Set(entitlements.activePlanCodes);

    const items: ExploreCourseItem[] = [];
    for (const row of resolvedRows.values()) {
      const planType: "semester" | "year" =
        row.plan_type === "year" ? "year" : "semester";
      const semesterNumbers = (row.semester_numbers ?? [])
        .map((n) => Number(n))
        .filter((n) => Number.isFinite(n) && n >= 1 && n <= 8)
        .sort((a, b) => a - b);

      // Gather subjects across all semesters in this bundle
      const bundleSubjectMap = new Map<string, CourseIncludedSubject>();
      for (const semNum of semesterNumbers) {
        const semMap = subjectsBySemester.get(semNum);
        if (!semMap) continue;
        for (const subj of semMap.values()) {
          bundleSubjectMap.set(`${semNum}:${subj.id}`, subj);
        }
      }

      const subjects = Array.from(bundleSubjectMap.values()).sort((a, b) =>
        a.semesterNumber !== b.semesterNumber
          ? a.semesterNumber - b.semesterNumber
          : a.code.localeCompare(b.code)
      );

      const ownedSemesters = semesterNumbers.filter((s) =>
        purchasedSemSet.has(s)
      );
      const isPurchased =
        activePlanSet.has(row.plan_code) ||
        (semesterNumbers.length > 0 &&
          ownedSemesters.length === semesterNumbers.length);

      const isRecommended =
        (planType === "semester" && row.semester_number === studentSemester) ||
        (planType === "year" && row.academic_year === studentAcademicYear);

      // Semesters 1 & 2 are common across departments; Sem 3–8 are department-aligned
      const isDeptScoped = semesterNumbers.some((s) => s >= 3);

      // Standardize displayed compare-at MRP for 1st Sem (₹599 vs ₹799) & 1st Year (₹999 vs ₹1,199)
      const resolvedOriginalPriceInr =
        planType === "semester" &&
        row.price_inr === 599 &&
        (!row.original_price_inr || row.original_price_inr <= row.price_inr)
          ? 799
          : planType === "year" &&
              row.price_inr === 999 &&
              (!row.original_price_inr || row.original_price_inr === 1198)
            ? 1199
            : row.original_price_inr;

      items.push({
        id: row.id,
        planCode: row.plan_code,
        planType,
        title: row.title,
        subtitle: row.subtitle,
        description: row.description,
        academicYear: row.academic_year,
        semesterNumber: row.semester_number,
        semesterNumbers,
        priceInr: row.price_inr,
        originalPriceInr: resolvedOriginalPriceInr,
        validityMonths: row.validity_months,
        thumbnailUrl: sanitizeCourseThumbnailUrl(row.thumbnail_url),
        features: Array.isArray(row.features) ? row.features : [],
        badgeText: row.badge_text,
        departmentLabel: isDeptScoped
          ? department.short_name || department.name
          : null,
        subjects,
        isRecommended,
        isPurchased,
        ownedSemesters,
      });
    }

    return items;
  }
);
