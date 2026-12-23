import { notFound, redirect } from "next/navigation";

import { getAuthenticatedUser } from "@/lib/supabase/server";
import { getStudentAcademicContext } from "@/lib/academic/student-context";
import {
  getAuthorizedSubjectWithUnits,
  getAuthorizedTopicsForUnit,
  getSubjectTeacherName,
} from "@/lib/dal/content-access";
import { isValidUuidLike } from "@/lib/security/crypto-edge";
import { VideosWorkspaceClient } from "@/components/videos/VideosWorkspaceClient";
import { PageTransition } from "@/components/ui/ViewTransitions";

type PageProps = {
  params: Promise<{
    subjectId: string;
    unitNumber: string;
    topicId: string;
  }>;
};

export default async function TopicVideoWatchPage({ params }: PageProps) {
  const user = await getAuthenticatedUser();

  if (!user) {
    redirect("/sign-in");
  }

  const [{ subjectId, unitNumber, topicId }, context] = await Promise.all([
    params,
    getStudentAcademicContext(user.id),
  ]);

  if (!context) {
    redirect("/onboarding");
  }

  if (!isValidUuidLike(topicId)) {
    notFound();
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

  const { subject, units: allUnits, semesterNumber } = authorized;

  const activeUnit = allUnits.find((u) => u.unit_number === parsedUnitNumber);
  if (!activeUnit) {
    notFound();
  }

  // Fetch sanitized topics strictly validated against THIS subject's `code` & chapter `unit_number`
  const [topics, resolvedTeacher] = await Promise.all([
    getAuthorizedTopicsForUnit(activeUnit.id, {
      subjectCode: subject.code,
      unitNumber: activeUnit.unit_number,
    }),
    getSubjectTeacherName(subject.id),
  ]);

  // Only expose uploaded, ready, subject-scoped lectures on the watch route and Prev/Next links
  const playableTopics = topics.filter((t) => Boolean(t.has_video));
  const activeTopicIndex = playableTopics.findIndex((t) => t.id === topicId);
  if (activeTopicIndex === -1) {
    notFound();
  }

  const activeTopic = playableTopics[activeTopicIndex];
  const previousRow =
    activeTopicIndex > 0 ? playableTopics[activeTopicIndex - 1] : null;
  const nextRow =
    activeTopicIndex < playableTopics.length - 1
      ? playableTopics[activeTopicIndex + 1]
      : null;

  return (
    <PageTransition>
      <VideosWorkspaceClient
        key={activeTopic.id}
        subjectId={subject.id}
        subjectCode={subject.code}
        subjectName={subject.name}
        semesterNumber={semesterNumber}
        studentId={user.id}
        studentName={user.fullName}
        studentEmail={user.email}
        unit={activeUnit}
        topic={activeTopic}
        previousTopic={
          previousRow
            ? {
                id: previousRow.id,
                topic_number: previousRow.topic_number,
                title: previousRow.video_title || previousRow.title,
              }
            : null
        }
        nextTopic={
          nextRow
            ? {
                id: nextRow.id,
                topic_number: nextRow.topic_number,
                title: nextRow.video_title || nextRow.title,
              }
            : null
        }
        defaultTeacherName={resolvedTeacher || "Qoncepto Faculty"}
      />
    </PageTransition>
  );
}
