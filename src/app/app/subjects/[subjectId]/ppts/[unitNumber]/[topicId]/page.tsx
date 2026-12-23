import { notFound, redirect } from "next/navigation";

import { getAuthenticatedUser } from "@/lib/supabase/server";
import { getStudentAcademicContext } from "@/lib/academic/student-context";
import {
  getAuthorizedSubjectWithUnits,
  getAuthorizedTopicsForUnit,
} from "@/lib/dal/content-access";
import { isValidUuidLike } from "@/lib/security/crypto-edge";
import { ProtectedPdfReaderClient } from "@/components/notes/ProtectedPdfReaderClient";

type PageProps = {
  params: Promise<{
    subjectId: string;
    unitNumber: string;
    topicId: string;
  }>;
};

export default async function TopicPptReaderPage({ params }: PageProps) {
  const user = await getAuthenticatedUser();
  if (!user) redirect("/sign-in");

  const [{ subjectId, unitNumber, topicId }, context] = await Promise.all([
    params,
    getStudentAcademicContext(user.id),
  ]);
  if (!context) redirect("/onboarding");

  if (!isValidUuidLike(topicId) || !/^\d+$/.test(unitNumber)) notFound();
  const parsedUnitNumber = Number.parseInt(unitNumber, 10);
  if (!Number.isSafeInteger(parsedUnitNumber)) notFound();

  const authorized = await getAuthorizedSubjectWithUnits(subjectId, context);
  if (!authorized) notFound();

  const { subject, units } = authorized;
  const activeUnit = units.find((u) => u.unit_number === parsedUnitNumber);
  if (!activeUnit) notFound();

  const topics = await getAuthorizedTopicsForUnit(activeUnit.id, {
    subjectCode: subject.code,
    unitNumber: activeUnit.unit_number,
  });

  const activeTopic = topics.find((t) => t.id === topicId && Boolean(t.has_ppt));
  if (!activeTopic) notFound();

  return (
    <ProtectedPdfReaderClient
      key={activeTopic.id}
      subjectId={subject.id}
      subjectName={subject.name}
      backHref={`/app/subjects/${subject.id}/ppts/${activeUnit.unit_number}`}
      backLabel="Slides"
      titleLabel={`${activeTopic.topic_number} · ${activeTopic.title}`}
      kind="ppt_view"
      resourceId={activeTopic.id}
      studentName={user.fullName}
      studentEmail={user.email}
      hasUploadedFile
      landscape
      completionResourceType="ppt"
      watchLectureHref={
        activeTopic.has_video
          ? `/app/subjects/${subject.id}/videos/${activeUnit.unit_number}/${activeTopic.id}`
          : null
      }
    />
  );
}
