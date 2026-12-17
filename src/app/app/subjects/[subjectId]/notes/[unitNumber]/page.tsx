import { notFound, redirect } from "next/navigation";

import {
  createServerSupabaseClient,
  getAuthenticatedUser,
} from "@/lib/supabase/server";
import { getStudentAcademicContext } from "@/lib/academic/student-context";
import { getAuthorizedTopicsForUnit } from "@/lib/dal/content-access";
import { isValidUuidLike } from "@/lib/security/crypto-edge";
import { NotesWorkspaceClient } from "@/components/notes/NotesWorkspaceClient";
import type { NoteUnit, Topic } from "@/components/notes/UnitSection";

type PageProps = {
  params: Promise<{
    subjectId: string;
    unitNumber: string;
  }>;
  searchParams: Promise<{
    topic?: string;
  }>;
};

export default async function ChapterNotesReaderPage({
  params,
  searchParams,
}: PageProps) {
  const user = await getAuthenticatedUser();

  if (!user) {
    redirect("/sign-in");
  }

  const [{ subjectId, unitNumber }, resolvedSearchParams, supabase, context] =
    await Promise.all([
      params,
      searchParams,
      createServerSupabaseClient(),
      getStudentAcademicContext(user.id),
    ]);

  if (!context) {
    redirect("/onboarding");
  }

  if (!isValidUuidLike(subjectId)) {
    notFound();
  }

  if (!/^\d+$/.test(unitNumber)) {
    notFound();
  }
  const parsedUnitNumber = Number.parseInt(unitNumber, 10);
  if (!Number.isSafeInteger(parsedUnitNumber)) {
    notFound();
  }

  const { university, course, department, semester } = context;

  // Parallelize subject lookup, curriculum access authorization, and units metadata
  const [subjectRes, accessRes, unitsRes] = await Promise.all([
    supabase
      .from("subjects")
      .select("id, code, name, category")
      .eq("id", subjectId)
      .eq("is_active", true)
      .maybeSingle(),
    supabase
      .from("curriculum_subjects")
      .select("id")
      .eq("university_id", university.id)
      .eq("course_id", course.id)
      .eq("semester_number", semester.semester_number)
      .eq("subject_id", subjectId)
      .eq("is_active", true)
      .or(`department_id.is.null,department_id.eq.${department.id}`)
      .limit(1)
      .maybeSingle(),
    supabase
      .from("subject_note_units")
      .select("*")
      .eq("subject_id", subjectId)
      .eq("is_active", true)
      .order("sort_order", { ascending: true })
      .order("unit_number", { ascending: true })
      .returns<Record<string, unknown>[]>(),
  ]);

  if (subjectRes.error) throw new Error(subjectRes.error.message);
  if (!subjectRes.data) notFound();
  const subject = subjectRes.data;

  if (accessRes.error) throw new Error(accessRes.error.message);
  if (!accessRes.data) notFound();

  if (unitsRes.error) throw new Error(unitsRes.error.message);
  // Sanitize unit DTO so raw `pdf_storage_path` is never leaked to client RSC props
  const allUnits: NoteUnit[] = (unitsRes.data ?? []).map((row) => ({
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
  }));

  const unitIndex = allUnits.findIndex(
    (u) => u.unit_number === parsedUnitNumber
  );
  if (unitIndex === -1) {
    notFound();
  }

  const activeUnit = allUnits[unitIndex];

  // Fetch sanitized topic metadata via the Zero-Trust server DAL (strips R2 paths & validates subject-code video scope)
  const topics = await getAuthorizedTopicsForUnit(activeUnit.id, {
    subjectCode: subject.code,
    unitNumber: activeUnit.unit_number,
  });

  const topicsByUnitRecord: Record<string, Topic[]> = {
    [activeUnit.id]: topics,
  };

  return (
    <NotesWorkspaceClient
      key={activeUnit.id}
      subjectId={subject.id}
      subjectName={subject.name}
      semesterNumber={semester.semester_number}
      studentName={user.fullName}
      studentEmail={user.email}
      units={[activeUnit]}
      initialTopicId={resolvedSearchParams.topic ?? null}
      topicsByUnit={topicsByUnitRecord}
    />
  );
}
