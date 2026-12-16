"use client";

import type { CSSProperties } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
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
  const completedCount = Math.min(totalUnits, progress.completedUnits.length);
  const percent =
    totalUnits > 0
      ? Math.min(100, Math.round((completedCount / totalUnits) * 100))
      : 0;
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
      id: "pyqs",
      title: "PYQs",
      description:
        "Year-wise and unit-wise university previous year question papers with high-weightage markings.",
      href: `/app/dashboard?tab=pyqs&subject=${subjectId}`,
      icon: History,
    },
    {
      id: "ppts",
      title: "Teacher PPTs",
      description:
        "Slide-by-slide faculty presentation decks aligned with every lecture for rapid revision.",
      href: `/app/dashboard?tab=ppts&subject=${subjectId}`,
      icon: Presentation,
    },
  ] as const;

  return (
    <div className="flex flex-col gap-5 pb-4">
      {/* 1. Spacious Subject Brief Container (Dynamic OKLCH Top-Right Glow + Unboxed Progress) */}
      <section
        style={{
          backgroundImage: `radial-gradient(circle at 96% 6%, rgb(${heroPalette.glowRgb} / 0.14) 0%, ${heroPalette.hoverBgHex} 34%, transparent 64%)`,
        }}
        className="relative min-h-[124px] sm:min-h-[172px] rounded-[18px] sm:rounded-[20px] bg-white border border-[#E2E8F0] px-4 py-4 sm:px-6 sm:py-7 flex flex-col justify-center overflow-hidden shadow-[0_6px_22px_-8px_rgba(15,23,42,0.06)]"
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 sm:gap-6">
          {/* Left: Subject Icon, Code, Title & Brief */}
          <div className="flex items-start gap-3 sm:gap-4 min-w-0">
            <div
              style={{
                backgroundColor: heroPalette.hoverBgHex,
                color: heroPalette.capHex,
                borderColor: heroPalette.hoverBorderHex,
              }}
              className="h-10 w-10 sm:h-12 sm:w-12 rounded-[12px] sm:rounded-[14px] border flex items-center justify-center shrink-0"
            >
              <SubjectIcon className="h-4 w-4 sm:h-5 sm:w-5" />
            </div>

            <div className="min-w-0">
              <div className="flex items-center flex-wrap gap-1.5 sm:gap-2">
                <span
                  style={{
                    backgroundColor: heroPalette.hoverBgHex,
                    borderColor: heroPalette.hoverBorderHex,
                    color: heroPalette.capHex,
                  }}
                  className="inline-flex items-center rounded-full border px-2 sm:px-2.5 py-0.5 font-mono text-[10px] sm:text-[10.5px] font-semibold tabular-nums"
                >
                  {code}
                </span>
                <span className="font-mono text-[10.5px] sm:text-[11px] font-medium text-[#64748B]">
                  SEM-{paddedSem} · {category || formatSubjectType(subjectType)}
                </span>
              </div>

              <h1 className="mt-2 sm:mt-2.5 text-lg sm:text-[24px] font-extrabold tracking-[-0.025em] text-[#171B2A] leading-tight">
                {name}
              </h1>
              <p className="mt-1 sm:mt-1.5 text-[12px] sm:text-[13px] leading-relaxed text-[#64748B] max-w-xl">
                {brief}
              </p>
            </div>
          </div>

          {/* Right: Clean Unboxed Inline Progress */}
          <div className="shrink-0 md:w-48 md:text-right">
            <div className="flex items-baseline justify-between md:justify-end gap-2.5 mb-1.5 sm:mb-2">
              <span className="font-mono text-[10.5px] sm:text-[11px] font-medium text-[#64748B] tabular-nums">
                {completedCount}/{totalUnits} units
              </span>
              <span className="font-mono text-base sm:text-xl font-extrabold tracking-tight text-[#171B2A] tabular-nums">
                {percent}%
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-slate-200/75 overflow-hidden">
              <div
                style={{
                  width: `${percent}%`,
                  backgroundColor:
                    percent >= 100 ? "#171B2A" : heroPalette.barHex,
                }}
                className="h-full rounded-full transition-all duration-500"
              />
            </div>
          </div>
        </div>
      </section>

      {/* 2. 2×2 Option Cards (2-per-row on Phone & Desktop + Dynamic OKLCH Backside Aura) */}
      <section aria-label="Subject resources">
        <div className="grid grid-cols-2 auto-rows-fr gap-2.5 sm:gap-4">
          {resourceCards.map((card, idx) => {
            const Icon = card.icon;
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
                className="group relative block h-full rounded-[16px] sm:rounded-[18px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2 focus-visible:ring-offset-[#F8FAFC]"
              >
                {/* Matching Diffused Backside Aura on Hover */}
                <span
                  aria-hidden="true"
                  style={{
                    background:
                      "radial-gradient(circle at 22% 50%, var(--chapter-aura), var(--chapter-hover-bg) 56%, transparent 78%)",
                  }}
                  className="pointer-events-none absolute -inset-1.5 z-0 rounded-[22px] blur-lg transform-gpu opacity-0 scale-95 transition-all duration-300 ease-out group-hover:opacity-50 group-hover:scale-[1.02] group-active:opacity-35 group-active:scale-100 motion-reduce:hidden"
                />

                <div className="chapter-card relative z-10 flex h-full min-h-[124px] sm:min-h-[112px] flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-4 md:gap-5 rounded-[16px] sm:rounded-[18px] border p-3.5 sm:px-5 sm:py-5 transform-gpu transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:-translate-y-1 group-hover:scale-[1.01] group-active:scale-[0.985]">
                  {/* Mobile Top Row: Icon + Accent Strip + Arrow | Desktop Left: Icon */}
                  <div className="flex items-center justify-between gap-2 sm:contents">
                    <div className="flex items-center gap-2 sm:contents">
                      <div className="chapter-card-icon shrink-0 flex h-9 w-9 sm:h-11 sm:w-11 items-center justify-center rounded-[11px] sm:rounded-[13px] bg-slate-100/80 text-slate-600 transition-all duration-200 group-hover:scale-105">
                        <Icon
                          className="h-[18px] w-[18px] sm:h-6 sm:w-6"
                          strokeWidth={1.7}
                        />
                      </div>

                      {/* Vertical Two-Tone Pill Bar (Compact on Phone, Full Height on >= sm) */}
                      <span
                        aria-hidden="true"
                        style={{
                          background: `linear-gradient(180deg, ${palette.capHex} 0%, ${palette.barHex} 100%)`,
                        }}
                        className="w-[4px] h-7 sm:w-[6px] sm:h-14 rounded-full shrink-0"
                      />
                    </div>

                    <ArrowRight className="chapter-card-open sm:hidden h-3.5 w-3.5 text-slate-400 shrink-0" />
                  </div>

                  {/* Title & Concise Copy */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <h2
                        style={{ color: palette.capHex }}
                        className="chapter-card-title text-[13px] sm:text-[15.5px] font-bold tracking-[-0.015em] leading-snug"
                      >
                        {card.title}
                      </h2>
                      <ArrowRight className="chapter-card-open hidden sm:block h-4 w-4 text-slate-400 group-hover:translate-x-0.5 transition-all shrink-0" />
                    </div>
                    <p className="mt-1 text-[11px] sm:text-[12.5px] leading-snug sm:leading-relaxed text-[#64748B] line-clamp-2">
                      {card.description}
                    </p>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}
