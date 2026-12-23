import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, FileText } from "lucide-react";

import { getAuthenticatedUser } from "@/lib/supabase/server";
import { getStudentAcademicContext } from "@/lib/academic/student-context";
import {
  getAuthorizedSubjectWithUnits,
  getTopicCountsByUnitIds,
} from "@/lib/dal/content-access";
import {
  ChaptersGridClient,
  type ChapterGridItem,
} from "@/components/notes/ChaptersGridClient";
import { PageTransition } from "@/components/ui/ViewTransitions";

type PageProps = {
  params: Promise<{ subjectId: string }>;
};

export default async function ShortNotesChaptersPage({ params }: PageProps) {
  const user = await getAuthenticatedUser();
  if (!user) redirect("/sign-in");

  const [{ subjectId }, context] = await Promise.all([
    params,
    getStudentAcademicContext(user.id),
  ]);
  if (!context) redirect("/onboarding");

  const authorized = await getAuthorizedSubjectWithUnits(subjectId, context);
  if (!authorized) notFound();

  const { subject, units, semesterNumber } = authorized;

  const topicCountsByUnit =
    units.length > 0
      ? await getTopicCountsByUnitIds(units.map((unit) => unit.id))
      : {};

  const chapters: ChapterGridItem[] = units.map((unit) => ({
    id: unit.id,
    unit_number: unit.unit_number,
    title: unit.title,
    topicsCount: topicCountsByUnit[unit.id] ?? 0,
    hasShortNotes: Boolean(unit.has_short_notes),
  }));

  return (
    <PageTransition>
      {chapters.length === 0 ? (
        <div className="flex flex-1 min-h-[340px] items-center justify-center">
          <div className="max-w-sm px-6 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-[14px] bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400">
              <FileText className="h-5 w-5" />
            </div>
            <h2 className="mt-4 text-lg font-extrabold text-[#171B2A] dark:text-slate-100">
              Short notes are not uploaded yet
            </h2>
            <p className="mt-1.5 text-[13px] leading-relaxed text-[#64748B] dark:text-slate-400">
              Short notes for {subject.name} have not been uploaded yet. Once
              uploaded, you can revise them right from here.
            </p>
            <Link
              href={`/app/subjects/${subject.id}`}
              className="mt-5 inline-flex items-center gap-1.5 rounded-full border border-[#E2E8F0] dark:border-white/10 bg-[#F8FAFC] dark:bg-[#1C2432] px-4 py-2 text-xs font-semibold text-[#171B2A] dark:text-slate-100 transition-colors hover:bg-slate-100 dark:hover:bg-[#242F42]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back to Subject</span>
            </Link>
          </div>
        </div>
      ) : (
        <ChaptersGridClient
          subjectId={subject.id}
          subjectCode={subject.code}
          subjectName={subject.name}
          semesterNumber={semesterNumber}
          chapters={chapters}
          mode="short-notes"
        />
      )}
    </PageTransition>
  );
}
