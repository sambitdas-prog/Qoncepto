import { notFound, redirect } from "next/navigation";

import { getAuthenticatedUser } from "@/lib/supabase/server";
import { getStudentAcademicContext } from "@/lib/academic/student-context";
import {
  getAuthorizedSubjectWithUnits,
  getAuthorizedTopicsForUnit,
} from "@/lib/dal/content-access";
import { NotesWorkspaceClient } from "@/components/notes/NotesWorkspaceClient";
import type { Topic } from "@/components/notes/UnitSection";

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

  const authorized = await getAuthorizedSubjectWithUnits(subjectId, context, {
    accessMode: "free_library",
  });
  if (!authorized) {
    notFound();
  }

  const { subject, units: allUnits, semesterNumber } = authorized;

  const activeUnit = allUnits.find((u) => u.unit_number === parsedUnitNumber);
  if (!activeUnit) {
    notFound();
  }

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
      semesterNumber={semesterNumber}
      studentName={user.fullName}
      studentEmail={user.email}
      units={[activeUnit]}
      initialTopicId={resolvedSearchParams.topic ?? null}
      topicsByUnit={topicsByUnitRecord}
    />
  );
}
