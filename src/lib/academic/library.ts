import { cache } from "react";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export interface LibrarySubjectItem {
  id: string;
  code: string;
  name: string;
  slug: string;
  category: string | null;
  subject_type: string;
  semesterNumber: number;
  /** Empty array means common across all departments (e.g. Sem 1 & Sem 2) */
  departmentCodes: string[];
  noteUnitsCount: number;
  pyqsCount: number;
}

/**
 * Fetches the full Free Library catalog of ALL departments' ALL semesters'
 * active subjects for a university & degree, along with published Note Unit
 * and PYQ counts. Cached per-request via React.cache().
 */
export const getFreeLibrarySubjects = cache(
  async function getFreeLibrarySubjects(
    universityId: string,
    courseId: string
  ): Promise<LibrarySubjectItem[]> {
    const db =
      createAdminSupabaseClient() ?? (await createServerSupabaseClient());

    const { data: rows, error } = await db
      .from("curriculum_subjects")
      .select(
        `
        semester_number,
        department_id,
        department:departments (
          short_name
        ),
        subject:subjects (
          id,
          code,
          name,
          slug,
          category,
          subject_type,
          is_active
        )
      `
      )
      .eq("university_id", universityId)
      .eq("course_id", courseId)
      .eq("is_active", true);

    if (error || !rows || rows.length === 0) {
      return [];
    }

    const bySubjectKey = new Map<
      string,
      { item: LibrarySubjectItem; deptSet: Set<string>; isCommon: boolean }
    >();

    for (const row of rows) {
      const semNum = Number(row.semester_number);
      const rawSubject = Array.isArray(row.subject)
        ? row.subject[0]
        : row.subject;
      if (!rawSubject || rawSubject.is_active === false || !Number.isFinite(semNum)) {
        continue;
      }

      const rawDept = Array.isArray(row.department)
        ? row.department[0]
        : row.department;
      const deptCode =
        rawDept && typeof rawDept.short_name === "string"
          ? rawDept.short_name.trim()
          : null;

      const key = `${semNum}:${rawSubject.id}`;
      let entry = bySubjectKey.get(key);
      if (!entry) {
        entry = {
          item: {
            id: rawSubject.id,
            code: rawSubject.code,
            name: rawSubject.name,
            slug: rawSubject.slug,
            category: rawSubject.category ?? null,
            subject_type: rawSubject.subject_type,
            semesterNumber: semNum,
            departmentCodes: [],
            noteUnitsCount: 0,
            pyqsCount: 0,
          },
          deptSet: new Set<string>(),
          isCommon: false,
        };
        bySubjectKey.set(key, entry);
      }

      if (!row.department_id) {
        entry.isCommon = true;
      } else if (deptCode) {
        entry.deptSet.add(deptCode);
      }
    }

    const items: LibrarySubjectItem[] = [];
    const subjectIdSet = new Set<string>();
    for (const entry of bySubjectKey.values()) {
      entry.item.departmentCodes = entry.isCommon
        ? []
        : Array.from(entry.deptSet).sort();
      items.push(entry.item);
      subjectIdSet.add(entry.item.id);
    }

    const subjectIds = Array.from(subjectIdSet);
    if (subjectIds.length > 0) {
      const [unitsRes, pyqsRes] = await Promise.all([
        db
          .from("subject_note_units")
          .select("subject_id")
          .in("subject_id", subjectIds)
          .eq("is_active", true),
        db
          .from("subject_pyqs")
          .select("subject_id")
          .in("subject_id", subjectIds)
          .eq("is_active", true)
          .not("storage_path", "is", null),
      ]);

      const noteCounts = new Map<string, number>();
      for (const row of unitsRes.data ?? []) {
        noteCounts.set(row.subject_id, (noteCounts.get(row.subject_id) ?? 0) + 1);
      }

      const pyqCounts = new Map<string, number>();
      for (const row of pyqsRes.data ?? []) {
        pyqCounts.set(row.subject_id, (pyqCounts.get(row.subject_id) ?? 0) + 1);
      }

      for (const item of items) {
        item.noteUnitsCount = noteCounts.get(item.id) ?? 0;
        item.pyqsCount = pyqCounts.get(item.id) ?? 0;
      }
    }

    return items.sort((a, b) =>
      a.semesterNumber !== b.semesterNumber
        ? a.semesterNumber - b.semesterNumber
        : a.code.localeCompare(b.code)
    );
  }
);
