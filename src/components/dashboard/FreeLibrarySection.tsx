"use client";

import {
  memo,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowUpRight,
  BookOpen,
  Check,
  ChevronDown,
  History,
  Search,
  X,
} from "lucide-react";
import type { LibrarySubjectItem } from "@/lib/academic/library";
import { getSubjectVisual } from "@/lib/academic/subject-visuals";
import { getChapterAccentPalette } from "@/lib/notes/chapter-colors";

export interface FreeLibrarySectionProps {
  mode: "notes" | "pyqs";
  studentSemesterNumber: number;
  subjects: LibrarySubjectItem[];
}

interface PreparedLibrarySubject {
  subject: LibrarySubjectItem;
  searchKey: string;
  deptTag: string;
  colorVars: CSSProperties;
  icon: ReturnType<typeof getSubjectVisual>["icon"];
}

const LibrarySubjectCard = memo(function LibrarySubjectCard({
  item,
  mode,
}: {
  item: PreparedLibrarySubject;
  mode: "notes" | "pyqs";
}) {
  const { subject, deptTag, colorVars, icon: Icon } = item;
  const href =
    mode === "notes"
      ? `/app/subjects/${subject.id}/notes`
      : `/app/subjects/${subject.id}/pyqs`;

  const metricLabel =
    mode === "notes"
      ? `${subject.noteUnitsCount} ${
          subject.noteUnitsCount === 1 ? "Unit" : "Units"
        }`
      : subject.pyqsCount > 0
        ? `${subject.pyqsCount} ${subject.pyqsCount === 1 ? "Paper" : "Papers"}`
        : "PYQ Archive";

  return (
    <Link
      href={href}
      prefetch={false}
      style={colorVars}
      className="group block h-full w-full text-left rounded-[14px] sm:rounded-[16px] bg-white dark:bg-[#161C26] border border-[#E2E8F0]/90 dark:border-white/[0.08] p-2.5 sm:p-3 flex flex-col justify-between gap-2 transition-[border-color,background-color,transform] duration-150 hover:border-slate-300 dark:hover:border-white/20 hover:bg-slate-50/70 dark:hover:bg-[#1A2230] active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
    >
      {/* Row 1: Icon + Subject Code + Arrow */}
      <div className="flex items-center justify-between gap-1.5 sm:gap-2">
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
          <div className="qoncepto-accent-chip h-7 w-7 sm:h-8 sm:w-8 rounded-[9px] sm:rounded-[10px] border flex items-center justify-center shrink-0">
            <Icon className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
          </div>
          <span className="qoncepto-accent-chip inline-flex items-center rounded-full border px-1.5 sm:px-2 py-0.5 font-mono text-[9px] sm:text-[9.5px] font-semibold tabular-nums truncate">
            {subject.code}
          </span>
        </div>

        <span className="hidden sm:flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-100/80 dark:bg-white/[0.06] text-slate-400 group-hover:text-[#171B2A] dark:group-hover:text-white transition-colors">
          <ArrowUpRight className="h-3 w-3" />
        </span>
      </div>

      {/* Row 2: Subject Name */}
      <h4 className="text-[12.5px] sm:text-[13.5px] font-bold tracking-[-0.015em] text-[#171B2A] dark:text-slate-100 leading-snug line-clamp-2">
        {subject.name}
      </h4>

      {/* Row 3: Department Chip + Units/PYQs Metric */}
      <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-100 dark:border-white/[0.06]">
        <span className="font-mono text-[9.5px] font-semibold text-[#64748B] dark:text-slate-400 truncate">
          {deptTag}
        </span>
        <span className="inline-flex items-center gap-1 font-mono text-[9.5px] font-semibold text-[#171B2A] dark:text-slate-200 tabular-nums shrink-0">
          {mode === "notes" ? (
            <BookOpen className="h-2.5 w-2.5 text-emerald-600 dark:text-emerald-400" />
          ) : (
            <History className="h-2.5 w-2.5 text-orange-600 dark:text-orange-400" />
          )}
          <span>{metricLabel}</span>
        </span>
      </div>
    </Link>
  );
});

export function FreeLibrarySection({
  mode,
  studentSemesterNumber,
  subjects,
}: FreeLibrarySectionProps) {
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const [selectedSemester, setSelectedSemester] = useState<number | "all">(
    "all"
  );
  const [mobileSemMenuOpen, setMobileSemMenuOpen] = useState(false);
  const mobileSemMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!mobileSemMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (
        mobileSemMenuRef.current &&
        !mobileSemMenuRef.current.contains(e.target as Node)
      ) {
        setMobileSemMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileSemMenuOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [mobileSemMenuOpen]);

  // Pre-compute visual palettes, icons, and search keys once per subject list
  const preparedSubjects = useMemo<PreparedLibrarySubject[]>(
    () =>
      subjects.map((subject, idx) => {
        const palette = getChapterAccentPalette(0, 1, subject.code || subject.id);
        const deptTag =
          subject.departmentCodes.length === 0
            ? "Common"
            : subject.departmentCodes.length <= 2
              ? subject.departmentCodes.join(" · ")
              : `${subject.departmentCodes.slice(0, 2).join(" · ")} +${
                  subject.departmentCodes.length - 2
                }`;

        return {
          subject,
          searchKey: `${subject.name} ${subject.code}`.toLowerCase(),
          deptTag,
          icon: getSubjectVisual(subject, idx).icon,
          colorVars: {
            "--chapter-cap": palette.capHex,
            "--chapter-bar": palette.barHex,
            "--chapter-hover-bg": palette.hoverBgHex,
            "--chapter-hover-border": palette.hoverBorderHex,
            "--chapter-glow-rgb": palette.glowRgb,
          } as CSSProperties,
        };
      }),
    [subjects]
  );

  const availableSemesters = useMemo(() => {
    const sems = new Set<number>();
    for (const s of subjects) sems.add(s.semesterNumber);
    return Array.from(sems).sort((a, b) => a - b);
  }, [subjects]);

  const normalizedQuery = deferredQuery.trim().toLowerCase();

  // When typing a search query, search across ALL semesters so a student never misses a subject
  const filteredGrouped = useMemo(() => {
    const map = new Map<number, PreparedLibrarySubject[]>();
    for (const item of preparedSubjects) {
      const sem = item.subject.semesterNumber;
      if (!normalizedQuery && selectedSemester !== "all" && sem !== selectedSemester) {
        continue;
      }
      if (normalizedQuery && !item.searchKey.includes(normalizedQuery)) {
        continue;
      }
      const list = map.get(sem);
      if (list) {
        list.push(item);
      } else {
        map.set(sem, [item]);
      }
    }

    return Array.from(map.entries()).sort((a, b) => a[0] - b[0]);
  }, [preparedSubjects, normalizedQuery, selectedSemester]);

  const totalMatches = useMemo(
    () => filteredGrouped.reduce((acc, [, list]) => acc + list.length, 0),
    [filteredGrouped]
  );

  const isNotes = mode === "notes";

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      {/* STATIC (NON-SCROLLABLE) TOP BAR: Title, Search, Semester Pills */}
      <div className="relative z-20 shrink-0 pb-2">
        {/* Row 1: Title + Desktop Subject Count / Phone Semester Selector Dropdown */}
        <div className="flex items-center justify-between gap-2 lg:min-h-[42px] lg:pr-[168px]">
          <h2 className="text-[24px] font-extrabold tracking-[-0.025em] text-[#171B2A] dark:text-slate-100 leading-tight truncate">
            {isNotes ? "Semester Notes" : "Previous Year Questions"}
          </h2>

          {/* Desktop / Tablet Subject Count */}
          <span className="hidden sm:inline font-mono text-[11px] font-medium text-[#64748B] dark:text-slate-400 tabular-nums shrink-0">
            {totalMatches} {totalMatches === 1 ? "Subject" : "Subjects"} · All
            Departments
          </span>

          {/* Phone-Only Sleek Semester Filter Dropdown */}
          <div ref={mobileSemMenuRef} className="relative sm:hidden shrink-0">
            <button
              type="button"
              onClick={() => setMobileSemMenuOpen((v) => !v)}
              aria-haspopup="listbox"
              aria-expanded={mobileSemMenuOpen}
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-bold transition-colors cursor-pointer touch-manipulation ${
                selectedSemester !== "all" && !normalizedQuery
                  ? "bg-[#FFFBEB] dark:bg-amber-500/15 border-amber-300/90 dark:border-amber-400/45 text-amber-900 dark:text-amber-200"
                  : "bg-white dark:bg-[#161C26] border-[#E2E8F0] dark:border-white/[0.1] text-[#171B2A] dark:text-slate-200"
              }`}
            >
              <span className="font-mono tabular-nums">
                {selectedSemester === "all" || normalizedQuery
                  ? "All Semesters"
                  : `Sem ${selectedSemester}`}
              </span>
              <ChevronDown
                className={`h-3 w-3 transition-transform duration-150 ${
                  mobileSemMenuOpen ? "rotate-180" : ""
                }`}
              />
            </button>

            <AnimatePresence>
              {mobileSemMenuOpen && (
                <motion.div
                  role="listbox"
                  aria-label="Filter by semester"
                  initial={{ opacity: 0, scale: 0.94, y: -6 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.95, y: -4 }}
                  transition={{ type: "spring", stiffness: 420, damping: 28 }}
                  style={{ transformOrigin: "top right" }}
                  className="qoncepto-liquid-glass absolute right-0 top-[calc(100%+6px)] z-40 w-44 rounded-[16px] p-1.5 text-[#171B2A] dark:text-slate-100 shadow-[0_14px_34px_-10px_rgba(15,23,42,0.24)]"
                >
                  <button
                    type="button"
                    role="option"
                    aria-selected={selectedSemester === "all" && !normalizedQuery}
                    onClick={() => {
                      setQuery("");
                      setSelectedSemester("all");
                      setMobileSemMenuOpen(false);
                    }}
                    className={`w-full flex items-center justify-between rounded-[10px] px-2.5 py-1.5 text-[12px] transition-colors cursor-pointer ${
                      selectedSemester === "all" && !normalizedQuery
                        ? "bg-[#FFFBEB] dark:bg-amber-500/15 text-amber-900 dark:text-amber-200 font-bold"
                        : "text-[#171B2A] dark:text-slate-200 hover:bg-slate-100/75 dark:hover:bg-white/[0.06] font-medium"
                    }`}
                  >
                    <span>All Semesters</span>
                    {selectedSemester === "all" && !normalizedQuery && (
                      <Check className="h-3.5 w-3.5 text-amber-600 dark:text-amber-300 shrink-0" />
                    )}
                  </button>

                  {availableSemesters.map((sem) => {
                    const isSelected =
                      selectedSemester === sem && !normalizedQuery;
                    const isCurrent = sem === studentSemesterNumber;
                    return (
                      <button
                        key={sem}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        onClick={() => {
                          setQuery("");
                          setSelectedSemester(sem);
                          setMobileSemMenuOpen(false);
                        }}
                        className={`w-full flex items-center justify-between rounded-[10px] px-2.5 py-1.5 text-[12px] transition-colors cursor-pointer ${
                          isSelected
                            ? "bg-[#FFFBEB] dark:bg-amber-500/15 text-amber-900 dark:text-amber-200 font-bold"
                            : "text-[#171B2A] dark:text-slate-200 hover:bg-slate-100/75 dark:hover:bg-white/[0.06] font-medium"
                        }`}
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <span>Semester {sem}</span>
                          {isCurrent && (
                            <span
                              title="Your current semester"
                              className="h-1.5 w-1.5 rounded-full bg-[#5B4DFF] dark:bg-[#A5B4FC]"
                            />
                          )}
                        </span>
                        {isSelected && (
                          <Check className="h-3.5 w-3.5 text-amber-600 dark:text-amber-300 shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* Row 2: Compact Search Bar */}
        <div className="relative mt-2">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400"
          />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              isNotes
                ? "Search notes by subject name or code (e.g. Physics, BS-PH101)..."
                : "Search PYQs by subject name or code (e.g. Data Structures, BS-M101)..."
            }
            aria-label="Search subjects by name or subject code"
            className="w-full rounded-[11px] bg-white dark:bg-[#161C26] border border-[#E2E8F0] dark:border-white/[0.09] pl-9 pr-8 py-2 text-[12.5px] sm:text-[13px] text-[#171B2A] dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#5B4DFF]/40 focus:border-[#5B4DFF] transition-colors"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 h-6 w-6 rounded-full hover:bg-slate-100 dark:hover:bg-white/10 flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Row 3: Compact Semester Filter Pills (Desktop / Tablet Only) */}
        <div className="hidden sm:flex no-scrollbar mt-2 items-center gap-1.5 overflow-x-auto">
          <button
            type="button"
            onClick={() => setSelectedSemester("all")}
            className={`px-2.5 py-1 rounded-full text-[11px] sm:text-[11.5px] whitespace-nowrap transition-colors cursor-pointer ${
              selectedSemester === "all" && !normalizedQuery
                ? "bg-[#FFFBEB] dark:bg-amber-500/15 border border-amber-300/90 dark:border-amber-400/45 text-amber-900 dark:text-amber-200 font-bold shadow-[0_2px_8px_-2px_rgba(245,158,11,0.18)]"
                : "bg-white dark:bg-[#161C26] border border-[#E2E8F0] dark:border-white/[0.08] text-[#64748B] dark:text-slate-300 font-semibold hover:text-[#171B2A] dark:hover:text-white"
            }`}
          >
            All Semesters
          </button>

          {availableSemesters.map((sem) => {
            const isSelected = selectedSemester === sem && !normalizedQuery;
            const isCurrent = sem === studentSemesterNumber;
            return (
              <button
                key={sem}
                type="button"
                onClick={() => {
                  setQuery("");
                  setSelectedSemester(sem);
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-mono text-[11px] whitespace-nowrap transition-colors cursor-pointer tabular-nums ${
                  isSelected
                    ? "bg-[#FFFBEB] dark:bg-amber-500/15 border border-amber-300/90 dark:border-amber-400/45 text-amber-900 dark:text-amber-200 font-bold shadow-[0_2px_8px_-2px_rgba(245,158,11,0.18)]"
                    : "bg-white dark:bg-[#161C26] border border-[#E2E8F0] dark:border-white/[0.08] text-[#64748B] dark:text-slate-300 font-semibold hover:text-[#171B2A] dark:hover:text-white"
                }`}
              >
                <span>Sem {sem}</span>
                {isCurrent && (
                  <span
                    title="Your current semester"
                    className={`h-1.5 w-1.5 rounded-full ${
                      isSelected ? "bg-amber-500 dark:bg-amber-300" : "bg-[#5B4DFF] dark:bg-[#A5B4FC]"
                    }`}
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* SCROLLABLE SUBJECT LIBRARY AREA */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain pt-3 pb-4 pr-0.5">
        {filteredGrouped.length > 0 ? (
          <div className="space-y-5">
            {filteredGrouped.map(([semNum, semSubjects]) => (
              <section
                key={semNum}
                aria-label={`Semester ${semNum} subjects`}
                style={{
                  contentVisibility: "auto",
                  containIntrinsicSize: "auto 320px",
                }}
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

                <div className="grid grid-cols-2 sm:grid-cols-[repeat(auto-fill,minmax(215px,1fr))] auto-rows-fr gap-2 sm:gap-3">
                  {semSubjects.map((item) => (
                    <LibrarySubjectCard
                      key={`${semNum}-${item.subject.id}`}
                      item={item}
                      mode={mode}
                    />
                  ))}
                </div>
              </section>
            ))}
          </div>
        ) : (
          <div className="min-h-[220px] flex flex-col items-center justify-center py-10 px-6 text-center">
            <p className="text-sm font-bold text-[#171B2A] dark:text-slate-100">
              No matching subjects found
            </p>
            <p className="mt-1 text-xs text-[#64748B] dark:text-slate-400">
              Try searching with a different subject name or university code
              (e.g. <span className="font-mono">BS-PH101</span>).
            </p>
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="mt-3 text-xs font-semibold text-[#5B4DFF] dark:text-[#A5B4FC] hover:underline cursor-pointer"
              >
                Clear search
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
