import { notFound, redirect } from "next/navigation";

import {
  createServerSupabaseClient,
  getAuthenticatedUser,
} from "@/lib/supabase/server";
import { getStudentAcademicContext } from "@/lib/academic/student-context";
import {
  getAuthorizedTopicsForUnit,
  getSubjectTeacherName,
} from "@/lib/dal/content-access";
import { isValidUuidLike } from "@/lib/security/crypto-edge";
import type { NoteUnit } from "@/components/notes/UnitSection";
import { WorkspaceHeader } from "@/components/notes/WorkspaceHeader";
import { ChapterVideoPlaylistClient } from "@/components/videos/ChapterVideoPlaylistClient";
import { PageTransition } from "@/components/ui/ViewTransitions";

type PageProps = {
  params: Promise<{
    subjectId: string;
    unitNumber: string;
  }>;
  searchParams: Promise<{
    topic?: string;
  }>;
};

export default async function ChapterVideosPlaylistPage({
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

  const { university, college, course, department, semester } = context;

  // Parallelize subject lookup, semester-scoped curriculum access check, and active units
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
  // Sanitize unit DTO (never expose raw `pdf_storage_path`, forward public Studio hero thumbnail URL)
  const allUnits: NoteUnit[] = (unitsRes.data ?? []).map((row) => {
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
      thumbnail_url: thumbnailUrl,
    };
  });

  const unitIndex = allUnits.findIndex(
    (u) => u.unit_number === parsedUnitNumber
  );
  if (unitIndex === -1) {
    notFound();
  }
  const activeUnit = allUnits[unitIndex];

  // Fetch sanitized topics (subject-code validated) and assigned teacher name in parallel
  const [topics, resolvedTeacher] = await Promise.all([
    getAuthorizedTopicsForUnit(activeUnit.id, {
      subjectCode: subject.code,
      unitNumber: activeUnit.unit_number,
    }),
    getSubjectTeacherName(subject.id),
  ]);

  // Backward-compatible redirect: if a legacy `?topic=<uuid>` query link hits the playlist route,
  // route directly to the dedicated Watch Page for that topic.
  if (
    resolvedSearchParams.topic &&
    topics.some((t) => t.id === resolvedSearchParams.topic)
  ) {
    redirect(
      `/app/subjects/${subject.id}/videos/${activeUnit.unit_number}/${resolvedSearchParams.topic}`
    );
  }

  const defaultTeacherName = resolvedTeacher || "Qoncepto Faculty";

  return (
    <PageTransition>
      <main className="min-h-screen bg-[#faf8ff] text-slate-900 antialiased selection:bg-amber-300 selection:text-slate-950">
        <WorkspaceHeader
          subjectId={subject.id}
          subjectName={subject.name}
          subjectCode={subject.code}
          universityName={university.short_name || university.name}
          collegeName={college.name}
          courseName={course.name}
          departmentCode={department.short_name || department.name}
          semesterNumber={semester.semester_number}
          studentName={user.fullName}
          backHref={`/app/subjects/${subject.id}/videos`}
          backLabel="Chapters"
          backTitle="Back to Video Chapters"
        />

        <ChapterVideoPlaylistClient
          subjectId={subject.id}
          subjectCode={subject.code}
          subjectName={subject.name}
          semesterNumber={semester.semester_number}
          unit={activeUnit}
          unitIndex={unitIndex}
          topics={topics}
          defaultTeacherName={defaultTeacherName}
        />
      </main>
    </PageTransition>
  );
}
