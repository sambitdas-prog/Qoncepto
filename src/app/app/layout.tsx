import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SingleSessionGuard } from "@/components/auth/SingleSessionGuard";
import { StudentWorkspaceFrame } from "@/components/dashboard/StudentWorkspaceFrame";
import { FloatingNavMenu } from "@/components/notes/FloatingNavMenu";
import { StudentProfileProvider } from "@/components/profile/StudentProfileContext";
import { AppThemeProvider } from "@/components/theme/AppThemeProvider";
import { getStudentBatchUpdates } from "@/lib/academic/batch-updates";
import { getStudentSemesterProgressSnapshot } from "@/lib/academic/progress-server";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import {
  getCurriculumSubjectsWithNotes,
  getStudentAcademicContext,
} from "@/lib/academic/student-context";
import { NO_INDEX_ROBOTS } from "@/lib/seo/config";
import { formatDeviceLabel } from "@/lib/utils/device";

export const metadata: Metadata = {
  title: "Student Workspace",
  robots: NO_INDEX_ROBOTS,
};

export default async function StudentLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getAuthenticatedUser();

  if (!user) {
    redirect("/sign-in");
  }

  // Ensure student has completed academic onboarding before accessing student routes.
  // React.cache() in getStudentAcademicContext ensures child pages reuse the result with 0 extra queries.
  const context = await getStudentAcademicContext(user.id);
  if (!context) {
    redirect("/onboarding");
  }

  const { subjects } = await getCurriculumSubjectsWithNotes(
    context.university.id,
    context.course.id,
    context.semester.semester_number,
    context.department.id
  );

  const batchUpdates = await getStudentBatchUpdates(
    user.id,
    context.semester.semester_number,
    subjects
  );

  const initialProgress = await getStudentSemesterProgressSnapshot(
    user.id,
    subjects,
    batchUpdates.hasSemesterBatch
  );

  return (
    <AppThemeProvider>
      <StudentProfileProvider
      student={{
        id: user.id,
        fullName: user.fullName,
        firstName: user.firstName,
        email: user.email,
        phone: user.phone,
        avatarUrl: user.avatarUrl,
        emailConfirmedAt: user.emailConfirmedAt,
        authProviders: user.authProviders,
        hasPasswordAuth: user.hasPasswordAuth,
        activeDeviceLabel: formatDeviceLabel(user.activeDeviceInfo),
        activeLoginAt: user.activeLoginAt,
      }}
      academic={context}
      subjects={subjects}
      initialProgress={initialProgress}
    >
      <SingleSessionGuard />
      <FloatingNavMenu />
      <StudentWorkspaceFrame
        studentName={user.fullName}
        firstName={user.firstName}
        studentEmail={user.email}
        avatarUrl={user.avatarUrl}
        universityName={context.university.short_name || context.university.name}
        collegeName={context.college.name}
        departmentCode={context.department.short_name || context.department.name}
        semesterNumber={context.semester.semester_number}
        subjects={subjects}
        hasPurchasedBatch={batchUpdates.hasPurchasedBatch}
        purchasedSubjectIds={batchUpdates.purchasedSubjectIds}
        initialUpdates={batchUpdates.updates}
      >
        {children}
      </StudentWorkspaceFrame>
    </StudentProfileProvider>
    </AppThemeProvider>
  );
}
