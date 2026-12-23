import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, Video } from "lucide-react";

import { getAuthenticatedUser } from "@/lib/supabase/server";
import { getStudentAcademicContext } from "@/lib/academic/student-context";
import {
  getAuthorizedSubjectWithUnits,
  getTopicCountsByUnitIds,
  getVideoCountsByUnitIds,
} from "@/lib/dal/content-access";
import {
  ChaptersGridClient,
  type ChapterGridItem,
} from "@/components/notes/ChaptersGridClient";
import { PageTransition } from "@/components/ui/ViewTransitions";

type PageProps = {
  params: Promise<{
    subjectId: string;
  }>;
};

export default async function VideoChaptersPage({ params }: PageProps) {
  const user = await getAuthenticatedUser();

  if (!user) {
    redirect("/sign-in");
  }

  const [{ subjectId }, context] = await Promise.all([
    params,
    getStudentAcademicContext(user.id),
  ]);

  if (!context) {
    redirect("/onboarding");
  }

  const authorized = await getAuthorizedSubjectWithUnits(subjectId, context);
  if (!authorized) {
    notFound();
  }

  const { subject, units, semesterNumber } = authorized;

  // Count published topics and subject-code-verified video lectures per chapter via Zero-Trust DAL
  const [topicCountsByUnit, videoSummary] =
    units.length > 0
      ? await Promise.all([
          getTopicCountsByUnitIds(units.map((unit) => unit.id)),
          getVideoCountsByUnitIds(units, subject.code),
        ])
      : [
          {} as Record<string, number>,
          { countsByUnit: {} as Record<string, number>, totalVideos: 0, unitsWithVideos: 0 },
        ];

  const chapters: ChapterGridItem[] = units.map((unit) => ({
    id: unit.id,
    unit_number: unit.unit_number,
    title: unit.title,
    topicsCount: topicCountsByUnit[unit.id] ?? 0,
    videosCount: videoSummary.countsByUnit[unit.id] ?? 0,
  }));

  return (
    <PageTransition>
      {chapters.length === 0 ? (
        <div className="flex flex-1 min-h-[340px] items-center justify-center">
          <div className="max-w-sm px-6 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-[14px] bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400">
              <Video className="h-5 w-5" />
            </div>
            <h2 className="mt-4 text-lg font-extrabold text-[#171B2A] dark:text-slate-100">
              Video lectures are not uploaded yet
            </h2>
            <p className="mt-1.5 text-[13px] leading-relaxed text-[#64748B] dark:text-slate-400">
              Video lectures for {subject.name} have not been uploaded yet. Once
              uploaded, you can watch them right from here.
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
          mode="videos"
        />
      )}
    </PageTransition>
  );
}
