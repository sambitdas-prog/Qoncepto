"use client";

import { Suspense, useMemo, useState, type CSSProperties } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { motion } from "motion/react";
import {
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileText,
  History,
  PlayCircle,
  Presentation,
  ShieldCheck,
} from "lucide-react";
import {
  getSubjectProgress,
  useOverallProgress,
  useSubjectProgress,
} from "@/lib/academic/progress-store";
import type { CurriculumSubject } from "@/lib/academic/student-context";
import { getSubjectVisual } from "@/lib/academic/subject-visuals";
import { getChapterAccentPalette } from "@/lib/notes/chapter-colors";
import { SettingsPanel } from "./SettingsPanel";
import type { WorkspaceNavTab } from "./StudentWorkspaceFrame";

type CourseFilter = "all" | "active" | "completed";
type UnuploadedTab = "pyqs" | "ppts" | "short-notes";

export interface StudentDashboardShellProps {
  courseName: string;
  semesterNumber: number;
  subjects: CurriculumSubject[];
}

const SPRING_SNAPPY = { type: "spring" as const, stiffness: 360, damping: 28 };

const RESOURCE_META: Record<
  UnuploadedTab,
  {
    heading: string;
    subtitle: string;
    ctaHint: string;
    emptyTitle: string;
    emptyBody: (subjectName: string) => string;
    icon: typeof History;
    iconBoxCls: string;
  }
> = {
  pyqs: {
    heading: "Previous Year Questions",
    subtitle: "PYQ Archive",
    ctaHint: "PYQs",
    emptyTitle: "PYQs are not uploaded yet",
    emptyBody: (subjectName) =>
      `Previous year question papers for ${subjectName} have not been uploaded yet. Once uploaded, you can access them right from here.`,
    icon: History,
    iconBoxCls: "bg-orange-50 dark:bg-orange-500/15 text-orange-600 dark:text-orange-400",
  },
  ppts: {
    heading: "Teacher PPTs",
    subtitle: "Lecture Decks",
    ctaHint: "PPTs",
    emptyTitle: "Teacher PPTs are not uploaded yet",
    emptyBody: (subjectName) =>
      `Lecture PPT decks for ${subjectName} have not been uploaded yet. Once uploaded, you can access them right from here.`,
    icon: Presentation,
    iconBoxCls: "bg-sky-50 dark:bg-sky-500/15 text-sky-600 dark:text-sky-400",
  },
  "short-notes": {
    heading: "Short Notes",
    subtitle: "Exam-Eve Ready",
    ctaHint: "Short Notes",
    emptyTitle: "Short Notes are not uploaded yet",
    emptyBody: (subjectName) =>
      `Chapter short notes for ${subjectName} have not been uploaded yet. Once uploaded, you can access them right from here.`,
    icon: FileText,
    iconBoxCls: "bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400",
  },
};

function BentoSubjectCard({
  subject,
  index,
  href,
  onSelect,
  ctaHint,
}: {
  subject: CurriculumSubject;
  index: number;
  href?: string;
  onSelect?: () => void;
  ctaHint?: string;
}) {
  const progress = useSubjectProgress(subject.id);
  const Icon = getSubjectVisual(subject, index).icon;
  const palette = getChapterAccentPalette(0, 1, subject.code || subject.id);

  const totalUnits = subject.noteUnitsCount;
  const completedCount = progress.completedCount;
  const totalPublished = progress.totalPublished;
  const percent = progress.percentage;
  const isComplete = totalPublished > 0 && percent >= 100;
  const estHours = Math.max(8, totalUnits * 4);

  const colorVars = {
    "--chapter-cap": palette.capHex,
    "--chapter-bar": palette.barHex,
    "--chapter-hover-bg": palette.hoverBgHex,
    "--chapter-hover-border": palette.hoverBorderHex,
    "--chapter-aura": palette.auraHex,
    "--chapter-glow-rgb": palette.glowRgb,
    "--chapter-click-bg": palette.clickBgHex,
    "--chapter-click-border": palette.clickBorderHex,
  } as CSSProperties;

  const wrapperClass =
    "group relative block h-full w-full text-left rounded-[16px] sm:rounded-[18px] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2 focus-visible:ring-offset-[#F8FAFC] dark:focus-visible:ring-offset-[#11151C]";

  const body = (
    <>
      {/* Matching Diffused Backside Aura on Hover */}
      <span
        aria-hidden="true"
        style={{ "--aura-origin": "75% 25%" } as CSSProperties}
        className="qoncepto-card-aura pointer-events-none absolute -inset-1.5 z-0 rounded-[22px] blur-lg transform-gpu opacity-0 scale-95 transition-all duration-300 ease-out group-hover:opacity-45 group-hover:scale-[1.02] group-active:opacity-30 group-active:scale-100 motion-reduce:hidden"
      />

      <div className="chapter-card relative z-10 h-full w-full rounded-[16px] sm:rounded-[18px] border p-2.5 sm:p-3.5 flex flex-col justify-between gap-2 sm:gap-3 overflow-hidden transform-gpu transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:-translate-y-1 group-hover:scale-[1.01] group-active:scale-[0.985]">
        {/* Row 1: Compact Icon Tile + Dynamic OKLCH Code Pill + Action Arrow */}
        <div className="flex items-center justify-between gap-1.5 sm:gap-2.5">
          <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0">
            <div className="chapter-card-icon qoncepto-accent-chip h-7 w-7 sm:h-9 sm:w-9 rounded-[9px] sm:rounded-[11px] flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105">
              <Icon className="h-3.5 w-3.5 sm:h-[17px] sm:w-[17px]" />
            </div>
            <div className="min-w-0 flex items-center gap-1.5">
              <span className="qoncepto-accent-chip inline-flex items-center rounded-full border px-1.5 sm:px-2 py-0.5 font-mono text-[9px] sm:text-[9.5px] font-semibold tabular-nums truncate">
                {subject.code}
              </span>
              {ctaHint && (
                <span className="hidden sm:inline font-mono text-[9.5px] font-medium text-slate-400 dark:text-slate-500 truncate">
                  {ctaHint}
                </span>
              )}
            </div>
          </div>

          <span className="chapter-card-open hidden sm:flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-100/80 dark:bg-white/[0.06] text-slate-400 transition-colors">
            <ArrowUpRight className="h-3 w-3 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
          </span>
        </div>

        {/* Row 2: Subject Title */}
        <div>
          <h3 className="chapter-card-title text-[12.5px] sm:text-[14px] font-bold tracking-[-0.015em] text-[#171B2A] dark:text-slate-100 leading-snug line-clamp-2 sm:line-clamp-1 transition-colors">
            {subject.name}
          </h3>
        </div>

        {/* Row 3: Compact 2-Cell Bento Metrics + Dynamic Progress */}
        <div className="flex flex-col gap-2 sm:gap-2.5">
          <div className="grid grid-cols-2 gap-1 sm:gap-1.5">
            <div className="rounded-[8px] sm:rounded-[10px] bg-slate-50/90 dark:bg-[#11151C] border border-slate-100 dark:border-white/[0.06] px-1.5 py-1 sm:px-2 sm:py-1.5 flex items-center gap-1 sm:gap-1.5 min-w-0">
              <BookOpen className="h-2.5 w-2.5 sm:h-3 sm:w-3 text-slate-400 shrink-0" />
              <span className="font-mono text-[9.5px] sm:text-[10.5px] font-semibold text-[#171B2A] dark:text-slate-200 leading-none tabular-nums truncate">
                {totalUnits} {totalUnits === 1 ? "Unit" : "Units"}
              </span>
            </div>

            <div className="rounded-[8px] sm:rounded-[10px] bg-slate-50/90 dark:bg-[#11151C] border border-slate-100 dark:border-white/[0.06] px-1.5 py-1 sm:px-2 sm:py-1.5 flex items-center gap-1 sm:gap-1.5 min-w-0">
              <Clock className="h-2.5 w-2.5 sm:h-3 sm:w-3 text-slate-400 shrink-0" />
              <span className="font-mono text-[9.5px] sm:text-[10.5px] font-semibold text-[#171B2A] dark:text-slate-200 leading-none tabular-nums truncate">
                ~{estHours}h
              </span>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between text-[10px] sm:text-[11px] mb-1">
              <span className="inline-flex items-center gap-1 text-[#64748B] dark:text-slate-400 font-medium">
                <CheckCircle2 className="h-2.5 w-2.5 text-slate-400" />
                <span>
                  {completedCount}/{totalPublished}
                </span>
              </span>
              <span
                className={`font-mono font-bold tabular-nums ${
                  percent === 0
                    ? "text-slate-400 dark:text-slate-500"
                    : isComplete
                      ? "text-[#171B2A] dark:text-emerald-400"
                      : "qoncepto-accent-title"
                }`}
              >
                {percent}%
              </span>
            </div>
            <div className="h-[4px] w-full rounded-full bg-slate-100 dark:bg-white/10 overflow-hidden">
              <div
                style={{
                  width: `${percent}%`,
                  backgroundColor: isComplete ? "#10B981" : palette.barHex,
                }}
                className="h-full rounded-full transition-all duration-500"
              />
            </div>
          </div>
        </div>
      </div>
    </>
  );

  if (onSelect) {
    return (
      <button
        type="button"
        onClick={onSelect}
        style={colorVars}
        className={wrapperClass}
      >
        {body}
      </button>
    );
  }

  return (
    <Link href={href ?? "#"} style={colorVars} className={wrapperClass}>
      {body}
    </Link>
  );
}

function StudentDashboardContent({
  courseName,
  semesterNumber,
  subjects,
}: StudentDashboardShellProps) {
  const searchParams = useSearchParams();
  const [courseFilter, setCourseFilter] = useState<CourseFilter>("all");

  const rawTab = searchParams.get("tab");
  const activeTab: WorkspaceNavTab =
    rawTab === "notes" ||
    rawTab === "videos" ||
    rawTab === "pyqs" ||
    rawTab === "ppts" ||
    rawTab === "short-notes" ||
    rawTab === "tests" ||
    rawTab === "explore" ||
    rawTab === "settings"
      ? rawTab
      : "courses";

  const selectedSubjectParam = searchParams.get("subject");
  const selectedResourceSubject = useMemo(
    () =>
      selectedSubjectParam
        ? (subjects.find((s) => s.id === selectedSubjectParam) ?? null)
        : null,
    [selectedSubjectParam, subjects]
  );

  const paddedSem = String(semesterNumber).padStart(2, "0");
  const overallProgress = useOverallProgress(
    useMemo(
      () => subjects.map((s) => ({ id: s.id, noteUnitsCount: s.noteUnitsCount })),
      [subjects]
    )
  );

  const filteredSubjects = useMemo(() => {
    if (courseFilter === "all") return subjects;
    return subjects.filter((subject) => {
      const p = getSubjectProgress(subject.id);
      const isDone = p.totalPublished > 0 && p.completedCount >= p.totalPublished;
      return courseFilter === "completed" ? isDone : !isDone;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subjects, courseFilter, overallProgress.completedUnits]);

  if (activeTab === "courses") {
    return (
      <div className="flex-1 flex flex-col">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-[22px] sm:text-[24px] font-extrabold tracking-[-0.025em] text-[#171B2A] dark:text-slate-100">
            My Courses
          </h2>
          <span className="font-mono text-[11px] font-medium text-[#64748B] dark:text-slate-400 tabular-nums">
            {courseName} · SEM-{paddedSem}
          </span>
        </div>

        {/* Filter Subbar */}
        <div className="mt-3 mb-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-5">
            {(
              [
                { id: "all", label: "All" },
                { id: "active", label: "Active" },
                { id: "completed", label: "Completed" },
              ] as const
            ).map((tab) => {
              const isSelected = courseFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCourseFilter(tab.id)}
                  className={`relative pb-2 text-[13.5px] transition-colors cursor-pointer ${
                    isSelected
                      ? "font-bold text-[#171B2A] dark:text-slate-100"
                      : "font-medium text-[#64748B] dark:text-slate-400 hover:text-[#171B2A] dark:hover:text-slate-100"
                  }`}
                >
                  {tab.label}
                  {isSelected && (
                    <motion.span
                      layoutId="dash-filter-dot"
                      transition={SPRING_SNAPPY}
                      className="absolute left-1/2 -translate-x-1/2 bottom-0 h-[5px] w-[5px] rounded-full bg-[#F59E0B]"
                    />
                  )}
                </button>
              );
            })}
          </div>

          {courseFilter !== "all" ? (
            <button
              type="button"
              onClick={() => setCourseFilter("all")}
              className="text-[12.5px] font-semibold text-amber-700 dark:text-amber-400 hover:underline cursor-pointer"
            >
              See all
            </button>
          ) : (
            <span className="text-[12px] font-medium text-slate-400 dark:text-slate-500 tabular-nums">
              {subjects.length}{" "}
              {subjects.length === 1 ? "subject" : "subjects"}
            </span>
          )}
        </div>

        {filteredSubjects.length > 0 ? (
          <div className="grid grid-cols-2 sm:grid-cols-[repeat(auto-fill,minmax(225px,1fr))] auto-rows-fr gap-2.5 sm:gap-3.5 pb-3">
            {filteredSubjects.map((subject, idx) => (
              <BentoSubjectCard
                key={subject.id}
                subject={subject}
                index={idx}
                href={`/app/subjects/${subject.id}`}
              />
            ))}
          </div>
        ) : (
          <div className="rounded-[22px] border border-dashed border-[#E2E8F0] dark:border-white/12 bg-white/80 dark:bg-[#161C26]/80 py-12 px-6 text-center">
            <p className="text-sm font-semibold text-[#171B2A] dark:text-slate-100">
              No {courseFilter} courses yet
            </p>
            <p className="mt-1 text-xs text-[#64748B] dark:text-slate-400">
              {courseFilter === "completed"
                ? "Complete all units of a subject to see it listed here."
                : "All your semester subjects are completed!"}
            </p>
            <button
              type="button"
              onClick={() => setCourseFilter("all")}
              className="mt-3 text-xs font-semibold text-amber-700 dark:text-amber-400 hover:underline cursor-pointer"
            >
              Show all courses
            </button>
          </div>
        )}
      </div>
    );
  }

  if (activeTab === "notes") {
    return (
      <div className="flex-1 flex flex-col">
        <div className="flex items-baseline justify-between gap-3 mb-4">
          <h2 className="text-[22px] sm:text-[24px] font-extrabold tracking-[-0.025em] text-[#171B2A] dark:text-slate-100">
            Semester Notes
          </h2>
          <span className="font-mono text-[11px] font-medium text-[#64748B] dark:text-slate-400">
            {overallProgress.totalUnits} Total Units
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-[repeat(auto-fill,minmax(225px,1fr))] auto-rows-fr gap-2.5 sm:gap-3.5 pb-3">
          {subjects.map((subject, idx) => (
            <BentoSubjectCard
              key={subject.id}
              subject={subject}
              index={idx}
              href={`/app/subjects/${subject.id}/notes`}
              ctaHint="Notes"
            />
          ))}
        </div>
      </div>
    );
  }

  if (activeTab === "videos") {
    return (
      <div className="flex-1 flex flex-col">
        <div className="flex items-baseline justify-between gap-3 mb-4">
          <h2 className="text-[22px] sm:text-[24px] font-extrabold tracking-[-0.025em] text-[#171B2A] dark:text-slate-100">
            Video Lectures
          </h2>
          <span className="font-mono text-[11px] font-medium text-[#64748B] dark:text-slate-400">
            Professor-Led
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-[repeat(auto-fill,minmax(225px,1fr))] auto-rows-fr gap-2.5 sm:gap-3.5 pb-3">
          {subjects.map((subject, idx) => (
            <BentoSubjectCard
              key={subject.id}
              subject={subject}
              index={idx}
              href={`/app/subjects/${subject.id}/videos`}
              ctaHint="Lectures"
            />
          ))}
        </div>
      </div>
    );
  }

  if (
    activeTab === "pyqs" ||
    activeTab === "ppts" ||
    activeTab === "short-notes"
  ) {
    const meta = RESOURCE_META[activeTab];
    const MetaIcon = meta.icon;

    if (selectedResourceSubject) {
      return (
        <div className="flex-1 flex flex-col">
          <button
            type="button"
            onClick={() =>
              window.history.pushState(null, "", `/app/dashboard?tab=${activeTab}`)
            }
            className="self-start inline-flex items-center gap-1.5 text-xs font-semibold text-[#64748B] dark:text-slate-400 hover:text-[#171B2A] dark:hover:text-slate-100 transition-colors cursor-pointer mb-5"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to {meta.heading}</span>
          </button>

          <div className="flex-1 flex items-center justify-center py-6">
            <div className="w-full max-w-lg rounded-[24px] bg-white dark:bg-[#161C26] border border-[#E2E8F0] dark:border-white/[0.08] p-6 sm:p-8 shadow-[0_8px_28px_-10px_rgba(15,23,42,0.06)] dark:shadow-none text-center">
              <div
                className={`mx-auto flex h-12 w-12 items-center justify-center rounded-[14px] ${meta.iconBoxCls}`}
              >
                <MetaIcon className="h-5 w-5" />
              </div>

              <p className="mt-4 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
                {selectedResourceSubject.code} · Sem {semesterNumber}
              </p>
              <h2 className="mt-1 text-lg sm:text-xl font-extrabold tracking-[-0.02em] text-[#171B2A] dark:text-slate-100">
                {meta.emptyTitle}
              </h2>
              <p className="mt-2 text-[13.5px] leading-relaxed text-[#64748B] dark:text-slate-400">
                {meta.emptyBody(selectedResourceSubject.name)}
              </p>

              <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
                <Link
                  href={`/app/subjects/${selectedResourceSubject.id}/notes`}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#171B2A] dark:bg-[#FACC15] hover:bg-slate-800 dark:hover:bg-[#FDE047] px-4 py-2 text-xs font-semibold text-[#FEF08A] dark:text-slate-950 transition-colors"
                >
                  <BookOpen className="h-3.5 w-3.5" />
                  <span>Open Chapter Notes</span>
                </Link>
                <Link
                  href={`/app/subjects/${selectedResourceSubject.id}/videos`}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#F8FAFC] dark:bg-[#1C2432] hover:bg-slate-100 dark:hover:bg-[#242F42] border border-[#E2E8F0] dark:border-white/10 px-4 py-2 text-xs font-semibold text-[#171B2A] dark:text-slate-100 transition-colors"
                >
                  <PlayCircle className="h-3.5 w-3.5 text-[#5B4DFF] dark:text-[#A5B4FC]" />
                  <span>Video Lectures</span>
                </Link>
              </div>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="flex-1 flex flex-col">
        <div className="flex items-baseline justify-between gap-3 mb-4">
          <h2 className="text-[22px] sm:text-[24px] font-extrabold tracking-[-0.025em] text-[#171B2A] dark:text-slate-100">
            {meta.heading}
          </h2>
          <span className="font-mono text-[11px] font-medium text-[#64748B] dark:text-slate-400">
            {meta.subtitle}
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-[repeat(auto-fill,minmax(225px,1fr))] auto-rows-fr gap-2.5 sm:gap-3.5 pb-3">
          {subjects.map((subject, idx) => (
            <BentoSubjectCard
              key={subject.id}
              subject={subject}
              index={idx}
              onSelect={() =>
                window.history.pushState(
                  null,
                  "",
                  `/app/dashboard?tab=${activeTab}&subject=${subject.id}`
                )
              }
              ctaHint={meta.ctaHint}
            />
          ))}
        </div>
      </div>
    );
  }

  if (activeTab === "tests") {
    return (
      <div className="flex-1 min-h-[320px] flex flex-col items-center justify-center text-center gap-4">
        <p className="text-lg font-bold tracking-[-0.02em] text-[#64748B] dark:text-slate-400">
          Coming Soon
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2.5 text-xs font-medium text-[#171B2A] dark:text-slate-200">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white dark:bg-[#161C26] border border-[#E2E8F0] dark:border-white/10 px-3.5 py-1.5 shadow-2xs">
            <ShieldCheck className="h-3.5 w-3.5 text-[#5B4DFF] dark:text-[#A5B4FC]" />
            <span>Proctored Mode</span>
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white dark:bg-[#161C26] border border-[#E2E8F0] dark:border-white/10 px-3.5 py-1.5 shadow-2xs">
            <ClipboardCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>Professor Checked</span>
          </span>
        </div>
      </div>
    );
  }

  if (activeTab === "settings") {
    return <SettingsPanel />;
  }

  return (
    <div className="flex-1 min-h-[320px] flex items-center justify-center">
      <p className="text-lg font-bold tracking-[-0.02em] text-[#64748B] dark:text-slate-400">
        Coming Soon
      </p>
    </div>
  );
}

export function StudentDashboardShell(props: StudentDashboardShellProps) {
  return (
    <Suspense fallback={null}>
      <StudentDashboardContent {...props} />
    </Suspense>
  );
}
