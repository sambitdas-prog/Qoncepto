import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { StudentHeaderName, UserMenu } from "@/components/auth/UserMenu";
import { FadeHeaderShell } from "@/components/ui/FadeHeaderShell";

type WorkspaceHeaderProps = {
  subjectId: string;
  subjectName: string;
  subjectCode: string;
  universityName: string;
  collegeName: string;
  courseName: string;
  departmentCode: string;
  semesterNumber: number;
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
  courseName,
  departmentCode,
  semesterNumber,
  studentName,
  backHref,
  backLabel = "Back",
  backTitle = "Back to Subject Overview",
}: WorkspaceHeaderProps) {
  const resolvedBackHref = backHref ?? `/app/subjects/${subjectId}`;

  return (
    <FadeHeaderShell surface="dashboard" className="z-40">
      <div className="h-14 sm:h-[68px] px-3.5 sm:px-6 lg:px-8 flex items-center justify-between gap-2.5 sm:gap-4">
        {/* Left: Minimal Back + Subject Context */}
        <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
          <Link
            href={resolvedBackHref}
            title={backTitle}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-950 transition-colors shrink-0"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>{backLabel}</span>
          </Link>

          <span
            aria-hidden="true"
            className="h-3.5 w-px bg-slate-200/90 shrink-0"
          />

          <div className="flex items-center gap-1.5 text-xs min-w-0">
            <span className="hidden xl:inline text-slate-500 truncate max-w-[150px]">
              {universityName}
            </span>
            <span className="hidden xl:inline text-slate-300 shrink-0">·</span>
            <span
              className="hidden 2xl:inline text-slate-400 truncate max-w-[160px]"
              title={collegeName}
            >
              {collegeName}
            </span>
            <span className="hidden 2xl:inline text-slate-300 shrink-0">·</span>
            <span className="font-semibold text-slate-900 truncate">
              {subjectName}
            </span>
            <span className="hidden sm:inline font-mono text-[11px] font-medium text-[#5B4DFF] shrink-0">
              {subjectCode}
            </span>
          </div>
        </div>

        {/* Right: Concise Academic Meta & Profile */}
        <div className="flex items-center gap-2.5 sm:gap-3.5 shrink-0">
          <div className="font-mono text-[11px] font-medium text-slate-600 tabular-nums whitespace-nowrap">
            <span className="hidden lg:inline font-sans text-xs text-slate-500">
              {courseName}
              <span className="mx-1.5 text-slate-300">·</span>
            </span>
            <span className="text-slate-800 font-semibold">
              {departmentCode}
            </span>
            <span className="mx-1 text-slate-300">·</span>
            <span className="text-[#5B4DFF]">
              <span className="sm:hidden">S{semesterNumber}</span>
              <span className="hidden sm:inline">Sem {semesterNumber}</span>
            </span>
          </div>

          <span
            aria-hidden="true"
            className="h-4 w-px bg-slate-200/90 shrink-0"
          />

          <div className="flex items-center gap-2.5">
            <UserMenu studentName={studentName} />
            {studentName && (
              <div className="hidden md:flex flex-col text-left">
                <span className="text-xs font-semibold text-slate-900 leading-tight">
                  <StudentHeaderName fallbackName={studentName} />
                </span>
                <span className="text-[10.5px] text-slate-400 font-medium">
                  {departmentCode} Student
                </span>
              </div>
            )}
          </div>
        </div>
      </div>
    </FadeHeaderShell>
  );
}
