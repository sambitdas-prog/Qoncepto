import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { StudentHeaderName, UserMenu } from "@/components/auth/UserMenu";

type WorkspaceHeaderProps = {
  subjectId: string;
  subjectName: string;
  subjectCode: string;
  universityName: string;
  collegeName: string;
  departmentCode: string;
  studentName?: string;
  backHref?: string;
  backLabel?: string;
  backTitle?: string;
};

export function WorkspaceHeader({
  subjectId,
  subjectName,
  subjectCode,
  universityName,
  collegeName,
  departmentCode,
  studentName,
  backHref,
  backLabel = "Back",
  backTitle = "Back to Subject Overview",
}: WorkspaceHeaderProps) {
  const resolvedBackHref = backHref ?? `/app/subjects/${subjectId}`;

  return (
    <header className="sticky top-0 z-40 w-full bg-white/95 dark:bg-[#0C1014]/95 backdrop-blur-sm border-b border-slate-200/75 dark:border-white/[0.08]">
      <div className="h-14 sm:h-[68px] px-3.5 sm:px-6 lg:px-8 flex items-center justify-between gap-2.5 sm:gap-4">
        {/* Left: Minimal Back + Subject Context */}
        <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
          <Link
            href={resolvedBackHref}
            title={backTitle}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white transition-colors shrink-0"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>{backLabel}</span>
          </Link>

          <span
            aria-hidden="true"
            className="h-3.5 w-px bg-slate-200/90 dark:bg-white/12 shrink-0"
          />

          <div className="flex items-center gap-1.5 text-xs min-w-0">
            <span className="hidden xl:inline text-slate-500 dark:text-slate-400 truncate max-w-[150px]">
              {universityName}
            </span>
            <span className="hidden xl:inline text-slate-300 dark:text-slate-600 shrink-0">·</span>
            <span
              className="hidden 2xl:inline text-slate-400 dark:text-slate-500 truncate max-w-[160px]"
              title={collegeName}
            >
              {collegeName}
            </span>
            <span className="hidden 2xl:inline text-slate-300 dark:text-slate-600 shrink-0">·</span>
            <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
              {subjectName}
            </span>
            <span className="hidden sm:inline font-mono text-[11px] font-medium text-[#5B4DFF] dark:text-[#A5B4FC] shrink-0">
              {subjectCode}
            </span>
          </div>
        </div>

        {/* Right: Avatar & Student Name / Branch */}
        <div className="flex items-center gap-2.5 shrink-0">
          <UserMenu studentName={studentName} />
          {studentName && (
            <div className="hidden md:flex flex-col text-left">
              <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 leading-tight">
                <StudentHeaderName fallbackName={studentName} />
              </span>
              <span className="text-[10.5px] text-slate-400 dark:text-slate-400 font-medium">
                {departmentCode} Student
              </span>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
