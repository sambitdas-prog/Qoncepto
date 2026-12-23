import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, History } from "lucide-react";

import { getAuthenticatedUser } from "@/lib/supabase/server";
import { checkStudentSubjectEntitlement } from "@/lib/academic/entitlements";
import { getStudentAcademicContext } from "@/lib/academic/student-context";
import { getAuthorizedPyqsForSubject } from "@/lib/dal/content-access";
import {
  ResourceCardsGridClient,
  type ResourceCardItem,
} from "@/components/notes/ResourceCardsGridClient";
import { PageTransition } from "@/components/ui/ViewTransitions";

type PageProps = {
  params: Promise<{ subjectId: string }>;
};

export default async function SubjectPyqsYearsPage({ params }: PageProps) {
  const user = await getAuthenticatedUser();
  if (!user) redirect("/sign-in");

  const [{ subjectId }, context] = await Promise.all([
    params,
    getStudentAcademicContext(user.id),
  ]);
  if (!context) redirect("/onboarding");

  const [authorized, entitlement] = await Promise.all([
    getAuthorizedPyqsForSubject(subjectId, context),
    checkStudentSubjectEntitlement(user.id, subjectId, context),
  ]);
  if (!authorized) notFound();

  const { subject, pyqs } = authorized;
  const backHref = entitlement.allowed
    ? `/app/subjects/${subject.id}`
    : "/app/dashboard?tab=pyqs";
  const backLabel = entitlement.allowed ? "Back to Subject" : "Back to PYQs";

  const items: ResourceCardItem[] = pyqs.map((pyq) => ({
    id: pyq.id,
    badgeText: String(pyq.exam_year),
    title: pyq.title,
    metaText: pyq.page_count
      ? `${pyq.page_count} ${pyq.page_count === 1 ? "Page" : "Pages"}`
      : "Question Paper",
    href: `/app/subjects/${subject.id}/pyqs/${pyq.id}`,
    seedNumber: pyq.exam_year,
  }));

  return (
    <PageTransition>
      {items.length === 0 ? (
        <div className="flex flex-1 min-h-[340px] items-center justify-center">
          <div className="max-w-sm px-6 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-[14px] bg-orange-50 dark:bg-orange-500/15 text-orange-600 dark:text-orange-400">
              <History className="h-5 w-5" />
            </div>
            <h2 className="mt-4 text-lg font-extrabold text-[#171B2A] dark:text-slate-100">
              PYQs are not uploaded yet
            </h2>
            <p className="mt-1.5 text-[13px] leading-relaxed text-[#64748B] dark:text-slate-400">
              Previous year question papers for {subject.name} have not been
              uploaded yet. Once uploaded, you can select them by year here.
            </p>
            <Link
              href={backHref}
              className="mt-5 inline-flex items-center gap-1.5 rounded-full border border-[#E2E8F0] dark:border-white/10 bg-[#F8FAFC] dark:bg-[#1C2432] px-4 py-2 text-xs font-semibold text-[#171B2A] dark:text-slate-100 transition-colors hover:bg-slate-100 dark:hover:bg-[#242F42]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>{backLabel}</span>
            </Link>
          </div>
        </div>
      ) : (
        <ResourceCardsGridClient
          subjectId={subject.id}
          subjectCode={subject.code}
          heading={`${subject.name} PYQs`}
          variant="pyq"
          items={items}
        />
      )}
    </PageTransition>
  );
}
