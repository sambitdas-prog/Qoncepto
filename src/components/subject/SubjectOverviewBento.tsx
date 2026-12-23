"use client";

import type { CSSProperties } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  FileText,
  History,
  PlayCircle,
  Presentation,
} from "lucide-react";
import { formatSubjectType } from "@/components/dashboard/SubjectCard";
import { useSubjectProgress } from "@/lib/academic/progress-store";
import { getSubjectVisual } from "@/lib/academic/subject-visuals";
import { getChapterAccentPalette } from "@/lib/notes/chapter-colors";

interface SubjectUnitItem {
  id: string;
  unit_number: number;
  title: string;
}

export interface SubjectOverviewBentoProps {
  subjectId: string;
  code: string;
  name: string;
  category: string | null;
  subjectType: string;
  description: string | null;
  universityName: string;
  departmentCode: string;
  semesterNumber: number;
  units: SubjectUnitItem[];
  videoLecturesCount: number;
  unitsWithVideosCount: number;
}

export function SubjectOverviewBento({
  subjectId,
  code,
  name,
  category,
  subjectType,
  description,
  universityName,
  semesterNumber,
  units,
  videoLecturesCount,
  unitsWithVideosCount,
}: SubjectOverviewBentoProps) {
  const progress = useSubjectProgress(subjectId);
  const SubjectIcon = getSubjectVisual({ code, name }).icon;
  const heroPalette = getChapterAccentPalette(0, 1, code || subjectId);

  const totalUnits = units.length;
  const completedCount = progress.completedCount;
  const totalPublished = progress.totalPublished;
  const percent = progress.percentage;
  const progressUnitLabel = progress.isBatchProgress ? "items" : "notes";
  const paddedSem = String(semesterNumber).padStart(2, "0");

  const brief =
    description?.trim() ||
    `Structured ${universityName} Semester ${semesterNumber} curriculum for ${name} — unit-by-unit exam notes, professor video lectures, PYQs, and faculty slide decks.`;

  const resourceCards = [
    {
      id: "videos",
      title: "Video Lectures",
      description:
        videoLecturesCount > 0
          ? `${videoLecturesCount} ${videoLecturesCount === 1 ? "lecture" : "lectures"} ready across ${unitsWithVideosCount} of ${totalUnits} units.`
          : totalUnits > 0
            ? `Topic-wise professor lectures organized across ${totalUnits} ${totalUnits === 1 ? "unit" : "units"}.`
            : "Professor-led video lectures mapped to this syllabus.",
      href: `/app/subjects/${subjectId}/videos`,
      icon: PlayCircle,
    },
    {
      id: "notes",
      title: "Chapter Notes",
      description:
        totalUnits > 0
          ? `${totalUnits} exam-oriented chapters with derivations, solved numericals, and syllabus mapping.`
          : "Structured unit-by-unit exam notes are being organized.",
      href: `/app/subjects/${subjectId}/notes`,
      icon: BookOpen,
    },
    {
      id: "short-notes",
      title: "Short Notes",
      description:
        totalUnits > 0
          ? `Concise exam-eve revision sheets covering key formulas across ${totalUnits} ${totalUnits === 1 ? "unit" : "units"}.`
          : "Concise exam-eve revision sheets for rapid last-minute revision.",
      href: `/app/subjects/${subjectId}/short-notes`,
      icon: FileText,
    },
    {
      id: "ppts",
      title: "Teacher PPTs",
      description:
        "Slide-by-slide faculty presentation decks aligned with every lecture for rapid revision.",
      href: `/app/subjects/${subjectId}/ppts`,
      icon: Presentation,
    },
    {
      id: "pyqs",
      title: "PYQs",
      description:
        "Year-wise and unit-wise university previous year question papers with high-weightage markings.",
      href: `/app/subjects/${subjectId}/pyqs`,
      icon: History,
    },
  ] as const;

  return (
    <div className="flex flex-col gap-5 pb-4">
      {/* 1. Spacious Subject Brief Container (Dynamic OKLCH Top-Right Glow + Unboxed Progress) */}
      <section
        style={
          {
            "--chapter-cap": heroPalette.capHex,
            "--chapter-bar": heroPalette.barHex,
            "--chapter-hover-bg": heroPalette.hoverBgHex,
            "--chapter-hover-border": heroPalette.hoverBorderHex,
            "--chapter-glow-rgb": heroPalette.glowRgb,
            backgroundImage: `radial-gradient(circle at 96% 6%, rgb(${heroPalette.glowRgb} / 0.16) 0%, transparent 62%)`,
          } as CSSProperties
        }
        className="relative min-h-[124px] sm:min-h-[172px] rounded-[18px] sm:rounded-[20px] bg-white dark:bg-[#161C26] border border-[#E2E8F0] dark:border-white/[0.08] px-4 py-4 sm:px-6 sm:py-7 flex flex-col justify-center overflow-hidden shadow-[0_6px_22px_-8px_rgba(15,23,42,0.06)] dark:shadow-none"
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 sm:gap-6">
          {/* Left: Subject Icon, Code, Title & Brief */}
          <div className="flex items-start gap-3 sm:gap-4 min-w-0">
            <div className="qoncepto-accent-chip h-10 w-10 sm:h-12 sm:w-12 rounded-[12px] sm:rounded-[14px] border flex items-center justify-center shrink-0">
              <SubjectIcon className="h-4 w-4 sm:h-5 sm:w-5" />
            </div>

            <div className="min-w-0">
              <div className="flex items-center flex-wrap gap-1.5 sm:gap-2">
                <span className="qoncepto-accent-chip inline-flex items-center rounded-full border px-2 sm:px-2.5 py-0.5 font-mono text-[10px] sm:text-[10.5px] font-semibold tabular-nums">
                  {code}
                </span>
                <span className="font-mono text-[10.5px] sm:text-[11px] font-medium text-[#64748B] dark:text-slate-400">
                  SEM-{paddedSem} · {category || formatSubjectType(subjectType)}
                </span>
              </div>

              <h1 className="mt-2 sm:mt-2.5 text-lg sm:text-[24px] font-extrabold tracking-[-0.025em] text-[#171B2A] dark:text-slate-100 leading-tight">
                {name}
              </h1>
              <p className="mt-1 sm:mt-1.5 text-[12px] sm:text-[13px] leading-relaxed text-[#64748B] dark:text-slate-400 max-w-xl">
                {brief}
              </p>
            </div>
          </div>

          {/* Right: Clean Unboxed Inline Progress */}
          <div className="shrink-0 md:w-48 md:text-right">
            <div className="flex items-baseline justify-between md:justify-end gap-2.5 mb-1.5 sm:mb-2">
              <span className="font-mono text-[10.5px] sm:text-[11px] font-medium text-[#64748B] dark:text-slate-400 tabular-nums">
                {completedCount}/{totalPublished} {progressUnitLabel}
              </span>
              <span className="font-mono text-base sm:text-xl font-extrabold tracking-tight text-[#171B2A] dark:text-slate-100 tabular-nums">
                {percent}%
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-slate-200/75 dark:bg-white/10 overflow-hidden">
              <div
                style={{
                  width: `${percent}%`,
                  backgroundColor:
                    percent >= 100 ? "#10B981" : heroPalette.barHex,
                }}
                className="h-full rounded-full transition-all duration-500"
              />
            </div>
          </div>
        </div>
      </section>

      {/* 2. Option Cards (Phone: 2×2 + slim PYQ banner | Tablet/PC: 2×2 + RHS square PYQ card spanning both rows) */}
      <section aria-label="Subject resources">
        <div className="grid grid-cols-2 md:auto-rows-fr gap-2.5 sm:gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_224px] lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_256px]">
          {resourceCards.map((card, idx) => {
            const Icon = card.icon;
            const isPyqSquare = card.id === "pyqs";
            const palette = getChapterAccentPalette(
              idx + 1,
              idx + 1,
              `${code || subjectId}-module`
            );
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

            return (
              <Link
                key={card.id}
                href={card.href}
                style={colorVars}
                className={`group relative block h-full rounded-[16px] sm:rounded-[18px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2 focus-visible:ring-offset-[#F8FAFC] dark:focus-visible:ring-offset-[#11151C] ${
                  isPyqSquare
                    ? "col-span-2 md:col-span-1 md:col-start-3 md:row-start-1 md:row-span-2"
                    : ""
                }`}
              >
                {/* Matching Diffused Backside Aura on Hover */}
                <span
                  aria-hidden="true"
                  style={
                    {
                      "--aura-origin": isPyqSquare ? "50% 45%" : "22% 50%",
                    } as CSSProperties
                  }
                  className="qoncepto-card-aura pointer-events-none absolute -inset-1.5 z-0 rounded-[22px] blur-lg transform-gpu opacity-0 scale-95 transition-all duration-300 ease-out group-hover:opacity-50 group-hover:scale-[1.02] group-active:opacity-35 group-active:scale-100 motion-reduce:hidden"
                />

                {isPyqSquare ? (
                  <div
                    style={{
                      backgroundImage: `radial-gradient(circle at 90% 10%, rgb(${palette.glowRgb} / 0.14) 0%, transparent 62%)`,
                    }}
                    className="chapter-card relative z-10 flex h-full flex-col justify-between gap-2 md:gap-4 rounded-[16px] sm:rounded-[18px] border px-3.5 py-2.5 sm:px-5 sm:py-3.5 md:p-5 overflow-hidden transform-gpu transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:-translate-y-1 group-hover:scale-[1.01] group-active:scale-[0.985]"
                  >
                    {/* Top Row: Compact Phone Header (Icon + Strip + PYQs + Arrow) | PC/Tablet Accent Icon + Pill */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 md:gap-0">
                        <div className="qoncepto-accent-chip shrink-0 flex h-8 w-8 sm:h-9 sm:w-9 md:h-11 md:w-11 items-center justify-center rounded-[10px] md:rounded-[13px] border transition-transform duration-200 group-hover:scale-105">
                          <Icon
                            className="h-4 w-4 sm:h-[18px] sm:w-[18px] md:h-5 md:w-5"
                            strokeWidth={1.8}
                          />
                        </div>

                        <span
                          aria-hidden="true"
                          className="subject-pill-bar md:hidden w-[4px] h-6 rounded-full shrink-0"
                        />

                        <span
                          aria-hidden="true"
                          className="chapter-card-title qoncepto-accent-title md:hidden text-[13.5px] sm:text-[15px] font-bold tracking-[-0.015em] leading-snug"
                        >
                          {card.title}
                        </span>
                      </div>

                      <ArrowRight className="chapter-card-open md:hidden h-3.5 w-3.5 sm:h-4 sm:w-4 text-slate-400 shrink-0" />

                      <span className="qoncepto-accent-chip hidden md:inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold tracking-wider uppercase">
                        Year-Wise
                      </span>
                    </div>

                    {/* Middle: Title with Colored Accent Bar (PC/Tablet) + Description */}
                    <div className="min-w-0">
                      <div className="sr-only md:not-sr-only md:flex md:items-center md:gap-2.5">
                        <span
                          aria-hidden="true"
                          className="subject-pill-bar w-[4px] h-5 rounded-full shrink-0"
                        />
                        <h2 className="chapter-card-title qoncepto-accent-title text-[18px] font-extrabold tracking-[-0.02em] leading-tight">
                          {card.title}
                        </h2>
                      </div>
                      <p className="text-[11px] sm:text-[12px] md:mt-2 md:text-[12.5px] leading-snug md:leading-relaxed text-[#64748B] dark:text-slate-400 line-clamp-2 md:line-clamp-3">
                        {card.description}
                      </p>
                    </div>

                    {/* Bottom Action Footer (PC/Tablet Square Card Only) */}
                    <div className="hidden md:flex items-center justify-between border-t border-slate-200/75 dark:border-white/[0.08] pt-3 text-[12px] font-semibold text-slate-600 dark:text-slate-300 group-hover:text-slate-900 dark:group-hover:text-white transition-colors">
                      <span>Open Archive</span>
                      <ArrowRight className="chapter-card-open h-4 w-4 text-slate-400 group-hover:translate-x-1 transition-transform shrink-0" />
                    </div>
                  </div>
                ) : (
                  <div className="chapter-card relative z-10 flex h-full min-h-[124px] sm:min-h-[112px] md:min-h-[118px] lg:min-h-[120px] flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-4 md:gap-3.5 lg:gap-4 rounded-[16px] sm:rounded-[18px] border p-3.5 sm:px-5 sm:py-5 md:px-4 md:py-4 lg:px-5 lg:py-5 transform-gpu transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:-translate-y-1 group-hover:scale-[1.01] group-active:scale-[0.985]">
                    {/* Mobile Top Row: Icon + Accent Strip + Arrow | Desktop Left: Icon */}
                    <div className="flex items-center justify-between gap-2 sm:contents">
                      <div className="flex items-center gap-2 sm:contents">
                        <div className="chapter-card-icon shrink-0 flex h-9 w-9 sm:h-11 sm:w-11 md:h-10 md:w-10 lg:h-11 lg:w-11 items-center justify-center rounded-[11px] sm:rounded-[13px] bg-slate-100/80 dark:bg-white/[0.07] text-slate-600 dark:text-slate-300 transition-all duration-200 group-hover:scale-105">
                          <Icon
                            className="h-[18px] w-[18px] sm:h-6 sm:w-6 md:h-5 md:w-5 lg:h-6 lg:w-6"
                            strokeWidth={1.7}
                          />
                        </div>

                        {/* Vertical Two-Tone Pill Bar */}
                        <span
                          aria-hidden="true"
                          className="subject-pill-bar w-[4px] h-7 sm:w-[6px] sm:h-14 md:w-[5px] md:h-12 lg:w-[6px] lg:h-14 rounded-full shrink-0"
                        />
                      </div>

                      <ArrowRight className="chapter-card-open sm:hidden h-3.5 w-3.5 text-slate-400 shrink-0" />
                    </div>

                    {/* Title & Concise Copy */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <h2 className="chapter-card-title qoncepto-accent-title text-[13px] sm:text-[15.5px] font-bold tracking-[-0.015em] leading-snug">
                          {card.title}
                        </h2>
                        <ArrowRight className="chapter-card-open hidden sm:block h-4 w-4 text-slate-400 group-hover:translate-x-0.5 transition-all shrink-0" />
                      </div>
                      <p className="mt-1 text-[11px] sm:text-[12.5px] leading-snug sm:leading-relaxed text-[#64748B] dark:text-slate-400 line-clamp-2">
                        {card.description}
                      </p>
                    </div>
                  </div>
                )}
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}
