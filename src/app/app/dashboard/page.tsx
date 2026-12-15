import { redirect } from "next/navigation";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import {
  getStudentAcademicContext,
  getCurriculumSubjectsWithNotes,
} from "@/lib/academic/student-context";
import { StudentDashboardShell } from "@/components/dashboard/StudentDashboardShell";
import { PageTransition } from "@/components/ui/ViewTransitions";

export default async function DashboardPage() {
  const user = await getAuthenticatedUser();
  if (!user) redirect("/sign-in");

  const context = await getStudentAcademicContext(user.id);
  if (!context) redirect("/onboarding");

  const { university, course, department, semester } = context;

  const { subjects } = await getCurriculumSubjectsWithNotes(
    university.id,
    course.id,
    semester.semester_number,
    department.id
  );

  return (
    <PageTransition>
      <StudentDashboardShell
        courseName={course.short_name || course.name}
        semesterNumber={semester.semester_number}
        subjects={subjects}
      />
    </PageTransition>
  );
}