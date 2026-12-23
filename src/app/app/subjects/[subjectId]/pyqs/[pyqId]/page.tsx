import { notFound, redirect } from "next/navigation";

import { getAuthenticatedUser } from "@/lib/supabase/server";
import { getStudentAcademicContext } from "@/lib/academic/student-context";
import { getAuthorizedPyqsForSubject } from "@/lib/dal/content-access";
import { isValidUuidLike } from "@/lib/security/crypto-edge";
import { ProtectedPdfReaderClient } from "@/components/notes/ProtectedPdfReaderClient";

type PageProps = {
  params: Promise<{
    subjectId: string;
    pyqId: string;
  }>;
};

export default async function PyqPdfReaderPage({ params }: PageProps) {
  const user = await getAuthenticatedUser();
  if (!user) redirect("/sign-in");

  const [{ subjectId, pyqId }, context] = await Promise.all([
    params,
    getStudentAcademicContext(user.id),
  ]);
  if (!context) redirect("/onboarding");

  if (!isValidUuidLike(pyqId)) notFound();

  const authorized = await getAuthorizedPyqsForSubject(subjectId, context);
  if (!authorized) notFound();

  const { subject, pyqs } = authorized;
  const activePyq = pyqs.find((p) => p.id === pyqId);
  if (!activePyq) notFound();

  return (
    <ProtectedPdfReaderClient
      key={activePyq.id}
      subjectId={subject.id}
      subjectName={subject.name}
      backHref={`/app/subjects/${subject.id}/pyqs`}
      backLabel="PYQs"
      titleLabel={`${activePyq.exam_year} · ${activePyq.title}`}
      kind="pyq_view"
      resourceId={activePyq.id}
      studentName={user.fullName}
      studentEmail={user.email}
      hasUploadedFile
    />
  );
}
