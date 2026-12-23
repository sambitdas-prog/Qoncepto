import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, Presentation } from "lucide-react";

import { getAuthenticatedUser } from "@/lib/supabase/server";
import { getStudentAcademicContext } from "@/lib/academic/student-context";
import {
  getAuthorizedSubjectWithUnits,
  getAuthorizedTopicsForUnit,
} from "@/lib/dal/content-access";
import {
  ResourceCardsGridClient,
  type ResourceCardItem,
} from "@/components/notes/ResourceCardsGridClient";
import { PageTransition } from "@/components/ui/ViewTransitions";

type PageProps = {
  params: Promise<{
    subjectId: string;
    unitNumber: string;
  }>;
};

export default async function ChapterPptsTopicsPage({ params }: PageProps) {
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

  const topics = await getAuthorizedTopicsForUnit(activeUnit.id, {
    subjectCode: subject.code,
    unitNumber: activeUnit.unit_number,
  });

  // Only list topics whose Teacher PPT PDF is actually uploaded and ready
  const uploadedPpts = topics.filter((t) => Boolean(t.has_ppt));

  const items: ResourceCardItem[] = uploadedPpts.map((topic, idx) => ({
    id: topic.id,
    badgeText: topic.topic_number,
    title: topic.title,
    metaText: `Topic ${topic.topic_number} Slides`,
    href: `/app/subjects/${subject.id}/ppts/${activeUnit.unit_number}/${topic.id}`,
    seedNumber: idx + 1,
  }));

  const paddedUnit = String(activeUnit.unit_number).padStart(2, "0");

  return (
    <PageTransition>
      {items.length === 0 ? (
        <div className="flex flex-1 min-h-[340px] items-center justify-center">
          <div className="max-w-sm px-6 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-[14px] bg-sky-50 dark:bg-sky-500/15 text-sky-600 dark:text-sky-400">
              <Presentation className="h-5 w-5" />
            </div>
            <h2 className="mt-4 text-lg font-extrabold text-[#171B2A] dark:text-slate-100">
              Teacher PPTs are not uploaded yet
            </h2>
            <p className="mt-1.5 text-[13px] leading-relaxed text-[#64748B] dark:text-slate-400">
              Lecture slides for Unit {paddedUnit} ({activeUnit.title}) will
              appear here once uploaded.
            </p>
            <Link
              href={`/app/subjects/${subject.id}/ppts`}
              className="mt-5 inline-flex items-center gap-1.5 rounded-full border border-[#E2E8F0] dark:border-white/10 bg-[#F8FAFC] dark:bg-[#1C2432] px-4 py-2 text-xs font-semibold text-[#171B2A] dark:text-slate-100 transition-colors hover:bg-slate-100 dark:hover:bg-[#242F42]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back to Chapters</span>
            </Link>
          </div>
        </div>
      ) : (
        <ResourceCardsGridClient
          subjectId={subject.id}
          subjectCode={subject.code}
          heading={`Unit ${paddedUnit} · ${activeUnit.title}`}
          variant="ppt"
          items={items}
        />
      )}
    </PageTransition>
  );
}
