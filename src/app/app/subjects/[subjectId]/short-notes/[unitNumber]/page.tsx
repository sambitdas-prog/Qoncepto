import { notFound, redirect } from "next/navigation";

import { getAuthenticatedUser } from "@/lib/supabase/server";
import { getStudentAcademicContext } from "@/lib/academic/student-context";
import { getAuthorizedSubjectWithUnits } from "@/lib/dal/content-access";
import { ProtectedPdfReaderClient } from "@/components/notes/ProtectedPdfReaderClient";

type PageProps = {
  params: Promise<{
    subjectId: string;
    unitNumber: string;
  }>;
};

export default async function ShortNotesReaderPage({ params }: PageProps) {
  const user = await getAuthenticatedUser();
  if (!user) redirect("/sign-in");

  const [{ subjectId, unitNumber }, context] = await Promise.all([
    params,
    getStudentAcademicContext(user.id),
  ]);
  if (!context) redirect("/onboarding");

  if (!/^\d+$/.test(unitNumber)) notFound();
  const parsedUnitNumber = Number.parseInt(unitNumber, 10);
  if (!Number.isSafeInteger(parsedUnitNumber)) notFound();

  const authorized = await getAuthorizedSubjectWithUnits(subjectId, context);
  if (!authorized) notFound();

  const { subject, units } = authorized;
  const activeUnit = units.find((u) => u.unit_number === parsedUnitNumber);
  if (!activeUnit) notFound();

  const paddedUnit = String(activeUnit.unit_number).padStart(2, "0");

  return (
    <ProtectedPdfReaderClient
      key={activeUnit.id}
      subjectId={subject.id}
      subjectName={subject.name}
      backHref={`/app/subjects/${subject.id}/short-notes`}
      backLabel="Short Notes"
      titleLabel={`Unit ${paddedUnit} · Short Notes`}
      kind="short_notes_view"
      resourceId={activeUnit.id}
      studentName={user.fullName}
      studentEmail={user.email}
      hasUploadedFile={Boolean(activeUnit.has_short_notes)}
      completionResourceType="short_notes"
    />
  );
}
