import { notFound, redirect } from "next/navigation";

import { getAuthenticatedUser } from "@/lib/supabase/server";
import { getStudentAcademicContext } from "@/lib/academic/student-context";
import {
  getAuthorizedSubjectWithUnits,
  getAuthorizedTopicsForUnit,
  getSubjectTeacherName,
} from "@/lib/dal/content-access";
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

  const [{ subjectId, unitNumber }, resolvedSearchParams, context] =
    await Promise.all([
      params,
      searchParams,
      getStudentAcademicContext(user.id),
    ]);

  if (!context) {
    redirect("/onboarding");
  }

  if (!/^\d+$/.test(unitNumber)) {
    notFound();
  }
  const parsedUnitNumber = Number.parseInt(unitNumber, 10);
  if (!Number.isSafeInteger(parsedUnitNumber)) {
    notFound();
  }

  const authorized = await getAuthorizedSubjectWithUnits(subjectId, context);
  if (!authorized) {
    notFound();
  }

  const { university, college, department } = context;
  const { subject, units: allUnits, semesterNumber } = authorized;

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

  // Only list video lectures that are actually uploaded, ready, and linked to this subject
  const uploadedTopics = topics.filter((t) => Boolean(t.has_video));

  // Backward-compatible redirect: if a legacy `?topic=<uuid>` query link hits the playlist route,
  // route directly to the dedicated Watch Page for that topic.
  if (
    resolvedSearchParams.topic &&
    uploadedTopics.some((t) => t.id === resolvedSearchParams.topic)
  ) {
    redirect(
      `/app/subjects/${subject.id}/videos/${activeUnit.unit_number}/${resolvedSearchParams.topic}`
    );
  }

  const defaultTeacherName = resolvedTeacher || "Qoncepto Faculty";

  return (
    <PageTransition>
      <main className="min-h-screen bg-[#F8FAFC] dark:bg-[#0C1014] text-slate-900 dark:text-slate-100 antialiased selection:bg-amber-300 selection:text-slate-950">
        <WorkspaceHeader
          subjectId={subject.id}
          subjectName={subject.name}
          subjectCode={subject.code}
          universityName={university.short_name || university.name}
          collegeName={college.name}
          departmentCode={department.short_name || department.name}
          studentName={user.fullName}
          backHref={`/app/subjects/${subject.id}/videos`}
          backLabel="Chapters"
          backTitle="Back to Video Chapters"
        />

        <ChapterVideoPlaylistClient
          subjectId={subject.id}
          subjectCode={subject.code}
          subjectName={subject.name}
          semesterNumber={semesterNumber}
          unit={activeUnit}
          unitIndex={unitIndex}
          topics={uploadedTopics}
          defaultTeacherName={defaultTeacherName}
        />
      </main>
    </PageTransition>
  );
}
