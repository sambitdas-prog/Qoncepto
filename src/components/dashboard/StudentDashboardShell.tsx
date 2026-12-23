"use client";

import { Suspense, useMemo, useState, type CSSProperties } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { motion } from "motion/react";
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Compass,
  ShieldCheck,
} from "lucide-react";
import type { ExploreCourseItem } from "@/lib/academic/course-catalog";
import type { LibrarySubjectItem } from "@/lib/academic/library";
import {
  getSubjectProgress,
  useOverallProgress,
  useSubjectProgress,
} from "@/lib/academic/progress-store";
import type { CurriculumSubject } from "@/lib/academic/student-context";
import { getSubjectVisual } from "@/lib/academic/subject-visuals";
import { getChapterAccentPalette } from "@/lib/notes/chapter-colors";
import { ExploreCoursesSection } from "./ExploreCoursesSection";
import { FreeLibrarySection } from "./FreeLibrarySection";
import { SettingsPanel } from "./SettingsPanel";
import type { WorkspaceNavTab } from "./StudentWorkspaceFrame";

type CourseFilter = "all" | "active" | "completed";
type PaidResourceTab = "ppts" | "short-notes";

export interface StudentDashboardShellProps {
  semesterNumber: number;
  subjects: CurriculumSubject[];
  librarySubjects: LibrarySubjectItem[];
  exploreCourses: ExploreCourseItem[];
}

const SPRING_SNAPPY = { type: "spring" as const, stiffness: 360, damping: 28 };

const PAID_RESOURCE_META: Record<
  PaidResourceTab,
  { heading: string; subtitle: string; ctaHint: string }
> = {
  ppts: {
    heading: "Teacher PPTs",
    subtitle: "Lecture Decks",
    ctaHint: "PPTs",
  },
  "short-notes": {
    heading: "Short Notes",
    subtitle: "Exam-Eve Ready",
    ctaHint: "Short Notes",
  },
};

function EmptyPurchasedCoursesState({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <div className="flex-1 min-h-[280px] flex flex-col items-center justify-center py-12 px-6 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-[14px] bg-[#EEF2FF] dark:bg-[#5B4DFF]/15 text-[#5B4DFF] dark:text-[#A5B4FC]">
        <Compass className="h-5 w-5" />
      </div>
      <h3 className="mt-4 text-base font-extrabold tracking-[-0.015em] text-[#171B2A] dark:text-slate-100">
        {title}
      </h3>
      <p className="mt-1.5 max-w-sm text-[13px] leading-relaxed text-[#64748B] dark:text-slate-400">
        {description}
      </p>
      <Link
        href="/app/dashboard?tab=explore"
        className="mt-5 inline-flex items-center gap-1.5 rounded-full bg-[#5B4DFF] hover:bg-[#4636E3] px-5 py-2.5 text-xs font-bold text-white shadow-[0_6px_18px_-4px_rgba(91,77,255,0.5)] transition-colors"
      >
        <span>Explore Courses</span>
        <ArrowRight className="h-3.5 w-3.5" />
      </Link>
    </div>
  );
}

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

function PurchasedSubjectsGrid({
  subjects,
  studentSemesterNumber,
  getHref,
  ctaHint,
}: {
  subjects: CurriculumSubject[];
  studentSemesterNumber: number;
  getHref: (subject: CurriculumSubject) => string;
  ctaHint?: string;
}) {
  const groups = useMemo(() => {
    const map = new Map<number, CurriculumSubject[]>();
    for (const subject of subjects) {
      const sem = subject.semesterNumber ?? studentSemesterNumber;
      const list = map.get(sem);
      if (list) {
        list.push(subject);
      } else {
        map.set(sem, [subject]);
      }
    }
    return Array.from(map.entries()).sort((a, b) => a[0] - b[0]);
  }, [subjects, studentSemesterNumber]);

  if (groups.length <= 1) {
    return (
      <div className="grid grid-cols-2 sm:grid-cols-[repeat(auto-fill,minmax(225px,1fr))] auto-rows-fr gap-2.5 sm:gap-3.5 pb-3">
        {subjects.map((subject, idx) => (
          <BentoSubjectCard
            key={subject.id}
            subject={subject}
            index={idx}
            href={getHref(subject)}
            ctaHint={
              ctaHint ??
              (subject.semesterNumber &&
              subject.semesterNumber !== studentSemesterNumber
                ? `SEM-${String(subject.semesterNumber).padStart(2, "0")}`
                : undefined)
            }
          />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-3">
      {groups.map(([semNum, semSubjects]) => (
        <section
          key={semNum}
          aria-label={`Semester ${semNum} subjects`}
          className="space-y-2.5"
        >
          <div className="flex items-center gap-2 pb-0.5">
            <h3 className="text-[13.5px] sm:text-[14.5px] font-bold tracking-[-0.015em] text-[#171B2A] dark:text-slate-100">
              Semester {semNum}
            </h3>
            {semNum === studentSemesterNumber && (
              <span className="rounded-full bg-amber-100/80 dark:bg-amber-500/15 px-2 py-0.5 font-mono text-[9.5px] font-semibold text-amber-800 dark:text-amber-300">
                Your Semester
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-[repeat(auto-fill,minmax(225px,1fr))] auto-rows-fr gap-2.5 sm:gap-3.5">
            {semSubjects.map((subject, idx) => (
              <BentoSubjectCard
                key={subject.id}
                subject={subject}
                index={idx}
                href={getHref(subject)}
                ctaHint={ctaHint}
              />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

function StudentDashboardContent({
  semesterNumber,
  subjects,
  librarySubjects,
  exploreCourses,
}: StudentDashboardShellProps) {
  const searchParams = useSearchParams();
  const [courseFilter, setCourseFilter] = useState<CourseFilter>("all");

  const rawTab = searchParams.get("tab");
  const defaultTab: WorkspaceNavTab = subjects.length > 0 ? "courses" : "explore";
  const activeTab: WorkspaceNavTab =
    rawTab === "courses" ||
    rawTab === "notes" ||
    rawTab === "videos" ||
    rawTab === "pyqs" ||
    rawTab === "ppts" ||
    rawTab === "short-notes" ||
    rawTab === "tests" ||
    rawTab === "explore" ||
    rawTab === "settings"
      ? rawTab
      : defaultTab;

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
        {/* STICKY MY COURSES HEADER — pins at top once greeting scrolls away */}
        <div className="sticky top-0 z-20 -mx-4 sm:-mx-5 lg:-mx-7 px-4 sm:px-5 lg:px-7 pt-0.5 pb-2.5 bg-[#F8FAFC] dark:bg-[#11151C] lg:pr-[168px]">
          <h2 className="text-[24px] font-extrabold tracking-[-0.025em] text-[#171B2A] dark:text-slate-100 leading-tight">
            My Courses
          </h2>

          {/* Filter Subbar */}
          <div className="mt-2.5 flex items-center justify-between gap-4">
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
                    className={`relative pb-1.5 text-[13.5px] transition-colors cursor-pointer ${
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

            {courseFilter !== "all" && (
              <button
                type="button"
                onClick={() => setCourseFilter("all")}
                className="text-[12.5px] font-semibold text-amber-700 dark:text-amber-400 hover:underline cursor-pointer"
              >
                See all
              </button>
            )}
          </div>
        </div>

        {/* COURSES BODY */}
        <div className="relative z-0 flex-1 pt-2.5 pb-2 flex flex-col">
          {subjects.length === 0 ? (
            <EmptyPurchasedCoursesState
              title="No courses purchased yet"
              description="Choose a semester or full-year course from Explore Courses. Once purchased, all included subjects will appear right here."
            />
          ) : filteredSubjects.length > 0 ? (
            <PurchasedSubjectsGrid
              subjects={filteredSubjects}
              studentSemesterNumber={semesterNumber}
              getHref={(subject) => `/app/subjects/${subject.id}`}
            />
          ) : (
            <div className="flex-1 min-h-[240px] flex flex-col items-center justify-center py-12 px-6 text-center">
              <p className="text-sm font-semibold text-[#171B2A] dark:text-slate-100">
                No {courseFilter} courses yet
              </p>
              <p className="mt-1 text-xs text-[#64748B] dark:text-slate-400">
                {courseFilter === "completed"
                  ? "Complete all units of a subject to see it listed here."
                  : "All your purchased subjects are completed!"}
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
      </div>
    );
  }

  if (activeTab === "notes") {
    return (
      <FreeLibrarySection
        mode="notes"
        studentSemesterNumber={semesterNumber}
        subjects={librarySubjects}
      />
    );
  }

  if (activeTab === "pyqs") {
    return (
      <FreeLibrarySection
        mode="pyqs"
        studentSemesterNumber={semesterNumber}
        subjects={librarySubjects}
      />
    );
  }

  if (activeTab === "videos") {
    return (
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
        <div className="shrink-0 pb-2.5 sm:pb-3">
          <div className="flex items-baseline justify-between gap-3 lg:min-h-[32px] lg:items-center lg:pr-[140px]">
            <h2 className="text-[24px] font-extrabold tracking-[-0.025em] text-[#171B2A] dark:text-slate-100 leading-tight">
              Video Lectures
            </h2>
            <span className="font-mono text-[11px] font-medium text-[#64748B] dark:text-slate-400">
              Professor-Led
            </span>
          </div>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain -mx-2.5 sm:-mx-4 px-2.5 sm:px-4 pt-3.5 pb-4 sm:pb-6 flex flex-col">
          {subjects.length === 0 ? (
            <EmptyPurchasedCoursesState
              title="Video Lectures are part of Qoncepto Courses"
              description="Purchase a semester or full-year course to unlock professor-led video lectures for all included subjects."
            />
          ) : (
            <PurchasedSubjectsGrid
              subjects={subjects}
              studentSemesterNumber={semesterNumber}
              getHref={(subject) => `/app/subjects/${subject.id}/videos`}
              ctaHint="Lectures"
            />
          )}
        </div>
      </div>
    );
  }

  if (activeTab === "ppts" || activeTab === "short-notes") {
    const meta = PAID_RESOURCE_META[activeTab];

    return (
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
        <div className="shrink-0 pb-2.5 sm:pb-3">
          <div className="flex items-baseline justify-between gap-3 lg:min-h-[32px] lg:items-center lg:pr-[140px]">
            <h2 className="text-[24px] font-extrabold tracking-[-0.025em] text-[#171B2A] dark:text-slate-100 leading-tight">
              {meta.heading}
            </h2>
            <span className="font-mono text-[11px] font-medium text-[#64748B] dark:text-slate-400">
              {meta.subtitle}
            </span>
          </div>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain -mx-2.5 sm:-mx-4 px-2.5 sm:px-4 pt-3.5 pb-4 sm:pb-6 flex flex-col">
          {subjects.length === 0 ? (
            <EmptyPurchasedCoursesState
              title={`${meta.heading} require an active course`}
              description={`Purchase a semester or full-year course to unlock ${meta.heading.toLowerCase()} for all included subjects.`}
            />
          ) : (
            <PurchasedSubjectsGrid
              subjects={subjects}
              studentSemesterNumber={semesterNumber}
              getHref={(subject) => `/app/subjects/${subject.id}/${activeTab}`}
              ctaHint={meta.ctaHint}
            />
          )}
        </div>
      </div>
    );
  }

  if (activeTab === "explore") {
    return (
      <ExploreCoursesSection
        semesterNumber={semesterNumber}
        courses={exploreCourses}
      />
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
