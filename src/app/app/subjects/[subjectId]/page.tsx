import { notFound, redirect } from "next/navigation";

import { getAuthenticatedUser } from "@/lib/supabase/server";
import { getStudentAcademicContext } from "@/lib/academic/student-context";
import {
  getAuthorizedSubjectWithUnits,
  getVideoCountsByUnitIds,
} from "@/lib/dal/content-access";
import { SubjectOverviewBento } from "@/components/subject/SubjectOverviewBento";
import { PageTransition } from "@/components/ui/ViewTransitions";

type PageProps = {
  params: Promise<{
    subjectId: string;
  }>;
};

export default async function SubjectPage({ params }: PageProps) {
  const user = await getAuthenticatedUser();

  if (!user) {
    redirect("/sign-in");
  }

  const [{ subjectId }, context] = await Promise.all([
    params,
    getStudentAcademicContext(user.id),
  ]);

  if (!context) {
    redirect("/onboarding");
  }

  const authorized = await getAuthorizedSubjectWithUnits(subjectId, context);
  if (!authorized) {
    notFound();
  }

  const { university, department } = context;
  const { subject, units: noteUnits, semesterNumber } = authorized;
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
        semesterNumber={semesterNumber}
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