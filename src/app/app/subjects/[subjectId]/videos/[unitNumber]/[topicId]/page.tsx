import { notFound, redirect } from "next/navigation";

import {
  createServerSupabaseClient,
  getAuthenticatedUser,
} from "@/lib/supabase/server";
import { getStudentAcademicContext } from "@/lib/academic/student-context";
import {
  getAuthorizedTopicsForUnit,
  getSubjectTeacherName,
} from "@/lib/dal/content-access";
import { isValidUuidLike } from "@/lib/security/crypto-edge";
import type { NoteUnit } from "@/components/notes/UnitSection";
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

  const [{ subjectId, unitNumber, topicId }, supabase, context] =
    await Promise.all([
      params,
      createServerSupabaseClient(),
      getStudentAcademicContext(user.id),
    ]);

  if (!context) {
    redirect("/onboarding");
  }

  if (!isValidUuidLike(subjectId) || !isValidUuidLike(topicId)) {
    notFound();
  }

  if (!/^\d+$/.test(unitNumber)) {
    notFound();
  }
  const parsedUnitNumber = Number.parseInt(unitNumber, 10);
  if (!Number.isSafeInteger(parsedUnitNumber)) {
    notFound();
  }

  const { university, course, department, semester } = context;

  // Parallelize subject lookup, semester-scoped curriculum access check, and active units
  const [subjectRes, accessRes, unitsRes] = await Promise.all([
    supabase
      .from("subjects")
      .select("id, code, name, category")
      .eq("id", subjectId)
      .eq("is_active", true)
      .maybeSingle(),
    supabase
      .from("curriculum_subjects")
      .select("id")
      .eq("university_id", university.id)
      .eq("course_id", course.id)
      .eq("semester_number", semester.semester_number)
      .eq("subject_id", subjectId)
      .eq("is_active", true)
      .or(`department_id.is.null,department_id.eq.${department.id}`)
      .limit(1)
      .maybeSingle(),
    supabase
      .from("subject_note_units")
      .select("id, unit_number, title, syllabus_text, important_topics")
      .eq("subject_id", subjectId)
      .eq("is_active", true)
      .order("sort_order", { ascending: true })
      .order("unit_number", { ascending: true })
      .returns<Record<string, unknown>[]>(),
  ]);

  if (subjectRes.error) throw new Error(subjectRes.error.message);
  if (!subjectRes.data) notFound();
  const subject = subjectRes.data;

  if (accessRes.error) throw new Error(accessRes.error.message);
  if (!accessRes.data) notFound();

  if (unitsRes.error) throw new Error(unitsRes.error.message);
  const allUnits: NoteUnit[] = (unitsRes.data ?? []).map((row) => ({
    id: String(row.id),
    unit_number: Number(row.unit_number ?? 1),
    title: String(row.title ?? ""),
    syllabus_text:
      typeof row.syllabus_text === "string" ? row.syllabus_text : null,
    important_topics: Array.isArray(row.important_topics)
      ? (row.important_topics as string[])
      : null,
  }));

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

  const activeTopicIndex = topics.findIndex((t) => t.id === topicId);
  if (activeTopicIndex === -1) {
    notFound();
  }

  const activeTopic = topics[activeTopicIndex];
  const previousRow =
    activeTopicIndex > 0 ? topics[activeTopicIndex - 1] : null;
  const nextRow =
    activeTopicIndex < topics.length - 1 ? topics[activeTopicIndex + 1] : null;

  return (
    <PageTransition>
      <VideosWorkspaceClient
        key={activeTopic.id}
        subjectId={subject.id}
        subjectCode={subject.code}
        subjectName={subject.name}
        semesterNumber={semester.semester_number}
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
