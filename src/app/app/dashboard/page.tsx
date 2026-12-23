import { redirect } from "next/navigation";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { getExploreCoursesCatalog } from "@/lib/academic/course-catalog";
import { getPurchasedCurriculumSubjects } from "@/lib/academic/entitlements";
import { getFreeLibrarySubjects } from "@/lib/academic/library";
import { getStudentAcademicContext } from "@/lib/academic/student-context";
import { StudentDashboardShell } from "@/components/dashboard/StudentDashboardShell";
import { PageTransition } from "@/components/ui/ViewTransitions";

export default async function DashboardPage() {
  const user = await getAuthenticatedUser();
  if (!user) redirect("/sign-in");

  const context = await getStudentAcademicContext(user.id);
  if (!context) redirect("/onboarding");

  const { university, course, semester } = context;

  const [{ subjects: purchasedSubjects }, librarySubjects, exploreCourses] =
    await Promise.all([
      getPurchasedCurriculumSubjects(user.id, context),
      getFreeLibrarySubjects(university.id, course.id),
      getExploreCoursesCatalog(context),
    ]);

  return (
    <PageTransition>
      <StudentDashboardShell
        semesterNumber={semester.semester_number}
        subjects={purchasedSubjects}
        librarySubjects={librarySubjects}
        exploreCourses={exploreCourses}
      />
    </PageTransition>
  );
}
