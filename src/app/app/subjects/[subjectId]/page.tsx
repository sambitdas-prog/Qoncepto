import { notFound, redirect } from "next/navigation";

import {
  createServerSupabaseClient,
  getAuthenticatedUser,
} from "@/lib/supabase/server";
import { getStudentAcademicContext } from "@/lib/academic/student-context";
import { getVideoCountsByUnitIds } from "@/lib/dal/content-access";
import { isValidUuidLike } from "@/lib/security/crypto-edge";
import { SubjectOverviewBento } from "@/components/subject/SubjectOverviewBento";
import { PageTransition } from "@/components/ui/ViewTransitions";

type PageProps = {
  params: Promise<{
    subjectId: string;
  }>;
};

type Subject = {
  id: string;
  code: string;
  name: string;
  slug: string;
  category: string | null;
  subject_type: string;
  description: string | null;
};

type NoteUnit = {
  id: string;
  unit_number: number;
  title: string;
  syllabus_text: string | null;
  important_topics: string[] | null;
};

export default async function SubjectPage({ params }: PageProps) {
  const user = await getAuthenticatedUser();

  if (!user) {
    redirect("/sign-in");
  }

  const { subjectId } = await params;
  if (!isValidUuidLike(subjectId)) {
    notFound();
  }
  const [supabase, context] = await Promise.all([
    createServerSupabaseClient(),
    getStudentAcademicContext(user.id),
  ]);

  if (!context) {
    redirect("/onboarding");
  }

  const { university, course, department, semester } = context;

  // Run subject, curriculum authorization, and note units in parallel
  const [subjectRes, curriculumRes, noteUnitsRes] = await Promise.all([
    supabase
      .from("subjects")
      .select("id, code, name, slug, category, subject_type, description")
      .eq("id", subjectId)
      .maybeSingle<Subject>(),
    supabase
      .from("curriculum_subjects")
      .select("id")
      .eq("subject_id", subjectId)
      .eq("university_id", university.id)
      .eq("course_id", course.id)
      .eq("semester_number", semester.semester_number)
      .eq("is_active", true)
      .or(`department_id.is.null,department_id.eq.${department.id}`)
      .maybeSingle(),
    supabase
      .from("subject_note_units")
      .select("id, unit_number, title, syllabus_text, important_topics")
      .eq("subject_id", subjectId)
      .eq("is_active", true)
      .order("unit_number", { ascending: true })
      .returns<NoteUnit[]>(),
  ]);

  if (subjectRes.error) {
    throw new Error(subjectRes.error.message);
  }

  if (!subjectRes.data) {
    notFound();
  }

  const subject = subjectRes.data;

  if (curriculumRes.error) {
    throw new Error(curriculumRes.error.message);
  }

  if (!curriculumRes.data) {
    notFound();
  }

  if (noteUnitsRes.error) {
    throw new Error(noteUnitsRes.error.message);
  }

  const noteUnits = noteUnitsRes.data ?? [];
  const totalUnits = noteUnits.length;

  const videoSummary =
    totalUnits > 0
      ? await getVideoCountsByUnitIds(noteUnits, subject.code)
      : { countsByUnit: {}, totalVideos: 0, unitsWithVideos: 0 };

  return (
    <PageTransition>
      <SubjectOverviewBento
        subjectId={subject.id}
        code={subject.code}
        name={subject.name}
        category={subject.category}
        subjectType={subject.subject_type}
        description={subject.description}
        universityName={university.short_name || university.name}
        departmentCode={department.short_name || department.name}
        semesterNumber={semester.semester_number}
        units={noteUnits.map((u) => ({
          id: u.id,
          unit_number: u.unit_number,
          title: u.title,
        }))}
        videoLecturesCount={videoSummary.totalVideos}
        unitsWithVideosCount={videoSummary.unitsWithVideos}
      />
    </PageTransition>
  );
}