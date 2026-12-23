"use client";

import type { CSSProperties } from "react";
import Link, { useLinkStatus } from "next/link";
import {
  Activity,
  Aperture,
  ArrowRight,
  Atom,
  BookOpen,
  Bookmark,
  Box,
  Check,
  Code2,
  Compass,
  Cpu,
  FileText,
  Flame,
  FlaskConical,
  Gauge,
  GraduationCap,
  Hexagon,
  Layers,
  Lightbulb,
  PlayCircle,
  Sigma,
  SunMedium,
  Target,
  Waves,
  Zap,
} from "lucide-react";
import { useSubjectProgress } from "@/lib/academic/progress-store";
import { getChapterAccentPalette } from "@/lib/notes/chapter-colors";

export type ChapterGridItem = {
  id: string;
  unit_number: number;
  title: string;
  topicsCount: number;
  videosCount?: number;
  pptsCount?: number;
  hasShortNotes?: boolean;
};

type ChaptersGridMode = "notes" | "videos" | "short-notes" | "ppts";

type ChaptersGridClientProps = {
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  semesterNumber: number;
  chapters: ChapterGridItem[];
  mode?: ChaptersGridMode;
};

type IconKey =
  | "activity"
  | "waves"
  | "gauge"
  | "sun"
  | "aperture"
  | "compass"
  | "zap"
  | "box"
  | "atom"
  | "hexagon"
  | "flame"
  | "cpu"
  | "flask"
  | "sigma"
  | "code"
  | "book"
  | "file"
  | "target"
  | "lightbulb"
  | "grad"
  | "bookmark"
  | "layers";

const FALLBACK_ICON_KEYS: IconKey[] = [
  "book",
  "file",
  "compass",
  "target",
  "lightbulb",
  "grad",
  "bookmark",
  "layers",
];

function resolveChapterIconKey(title: string, index: number): IconKey {
  const t = title.toLowerCase();

  if (t.includes("harmonic")) return "activity";
  if (t.includes("damped") || t.includes("wave") || t.includes("acoustic")) return "waves";
  if (t.includes("forced") || t.includes("vibrat") || t.includes("oscillat")) return "gauge";
  if (t.includes("interference")) return "sun";
  if (t.includes("diffraction")) return "aperture";
  if (t.includes("polariz")) return "compass";
  if (t.includes("laser") || t.includes("photonic")) return "zap";
  if (t.includes("hologra") || t.includes("3d")) return "box";
  if (t.includes("quantum") || t.includes("atom") || t.includes("nucle")) return "atom";
  if (t.includes("crystal") || t.includes("lattice") || t.includes("solid")) return "hexagon";
  if (t.includes("thermo") || t.includes("heat") || t.includes("entropy")) return "flame";
  if (t.includes("electro") || t.includes("magnet") || t.includes("circuit")) return "cpu";
  if (t.includes("chem") || t.includes("molec") || t.includes("react")) return "flask";
  if (t.includes("math") || t.includes("calcul") || t.includes("matrix") || t.includes("equat")) {
    return "sigma";
  }
  if (t.includes("program") || t.includes("code") || t.includes("algo") || t.includes("data")) {
    return "code";
  }

  return FALLBACK_ICON_KEYS[index % FALLBACK_ICON_KEYS.length];
}

function ChapterIcon({
  title,
  index,
}: {
  title: string;
  index: number;
}) {
  const iconKey = resolveChapterIconKey(title, index);
  const props = { className: "h-4 w-4", strokeWidth: 1.75 };

  switch (iconKey) {
    case "activity":
      return <Activity {...props} />;
    case "waves":
      return <Waves {...props} />;
    case "gauge":
      return <Gauge {...props} />;
    case "sun":
      return <SunMedium {...props} />;
    case "aperture":
      return <Aperture {...props} />;
    case "compass":
      return <Compass {...props} />;
    case "zap":
      return <Zap {...props} />;
    case "box":
      return <Box {...props} />;
    case "atom":
      return <Atom {...props} />;
    case "hexagon":
      return <Hexagon {...props} />;
    case "flame":
      return <Flame {...props} />;
    case "cpu":
      return <Cpu {...props} />;
    case "flask":
      return <FlaskConical {...props} />;
    case "sigma":
      return <Sigma {...props} />;
    case "code":
      return <Code2 {...props} />;
    case "file":
      return <FileText {...props} />;
    case "target":
      return <Target {...props} />;
    case "lightbulb":
      return <Lightbulb {...props} />;
    case "grad":
      return <GraduationCap {...props} />;
    case "bookmark":
      return <Bookmark {...props} />;
    case "layers":
      return <Layers {...props} />;
    case "book":
    default:
      return <BookOpen {...props} />;
  }
}

function ChapterCardBody({
  chapter,
  chapterIndex,
  subjectId,
  isCompleted,
  mode,
}: {
  chapter: ChapterGridItem;
  chapterIndex: number;
  subjectId: string;
  isCompleted: boolean;
  mode: ChaptersGridMode;
}) {
  const { pending } = useLinkStatus();
  const isVideosMode = mode === "videos";
  const isPptsMode = mode === "ppts";
  const isShortNotesMode = mode === "short-notes";
  const videosCount = chapter.videosCount ?? 0;
  const pptsCount = chapter.pptsCount ?? 0;
  const paddedNumber = String(chapter.unit_number).padStart(2, "0");
  const palette = getChapterAccentPalette(
    chapterIndex,
    chapter.unit_number,
    subjectId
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
    <div style={colorVars} className="relative h-full">
      {/* Diffused Backside Aura Light (matches this chapter's color bar; dark-shaded in Dark Mode) */}
      <span
        aria-hidden
        style={{ "--aura-origin": "82% 50%" } as CSSProperties}
        className={`qoncepto-card-aura pointer-events-none absolute -inset-1.5 z-0 rounded-[22px] blur-lg transform-gpu transition-all duration-300 ease-out motion-reduce:hidden ${
          pending
            ? "opacity-35 scale-100"
            : "opacity-0 scale-95 group-hover:opacity-50 group-hover:scale-[1.02] group-active:opacity-35 group-active:scale-100"
        }`}
      />

      <div
        data-pending={pending ? "true" : undefined}
        className={`chapter-card relative z-10 flex h-full min-h-[132px] sm:min-h-[146px] flex-row items-stretch overflow-hidden rounded-[15px] sm:rounded-[16px] border transform-gpu transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] select-none motion-reduce:transition-none ${
          pending
            ? "scale-[0.985] motion-reduce:scale-100"
            : "group-hover:-translate-y-1 group-hover:scale-[1.015] group-active:scale-[0.985] motion-reduce:group-hover:translate-y-0 motion-reduce:group-hover:scale-100 motion-reduce:group-active:scale-100"
        }`}
      >
        {/* Left Main Content Area */}
        <div className="flex flex-1 min-w-0 flex-col justify-between px-2.5 py-3 sm:px-3.5 sm:py-4">
          <div>
            {/* Top Icon + Subtle Completion Status */}
            <div className="flex items-center justify-between gap-1.5 sm:gap-2">
              <span className="chapter-card-icon inline-flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-[9px] sm:rounded-[10px] bg-slate-100/80 dark:bg-white/[0.07] text-slate-700 dark:text-slate-300 transition-all duration-200 group-hover:scale-105">
                <ChapterIcon title={chapter.title} index={chapterIndex} />
              </span>

              {isVideosMode
                ? videosCount > 0 && (
                    <span className="inline-flex items-center gap-0.5 sm:gap-1 rounded-full border border-amber-200/70 dark:border-amber-400/35 bg-amber-50 dark:bg-amber-500/15 px-1.5 sm:px-2 py-0.5 text-[8.5px] sm:text-[9.5px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                      <PlayCircle className="h-2.5 w-2.5" />
                      Ready
                    </span>
                  )
                : isPptsMode
                  ? pptsCount > 0 && (
                      <span className="inline-flex items-center gap-0.5 sm:gap-1 rounded-full border border-sky-200/70 dark:border-sky-400/35 bg-sky-50 dark:bg-sky-500/15 px-1.5 sm:px-2 py-0.5 text-[8.5px] sm:text-[9.5px] font-bold uppercase tracking-wider text-sky-700 dark:text-sky-300">
                        Ready
                      </span>
                    )
                  : isShortNotesMode
                    ? chapter.hasShortNotes && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-rose-200/70 dark:border-rose-400/35 bg-rose-50 dark:bg-rose-500/15 px-1.5 sm:px-2 py-0.5 text-[8.5px] sm:text-[9.5px] font-bold uppercase tracking-wider text-rose-700 dark:text-rose-300">
                          Ready
                        </span>
                      )
                    : isCompleted && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200/70 dark:border-emerald-400/35 bg-emerald-50 dark:bg-emerald-500/15 px-1.5 sm:px-2 py-0.5 text-[8.5px] sm:text-[9.5px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                          Done
                        </span>
                      )}
            </div>

            {/* Chapter Title */}
            <h2 className="chapter-card-title mt-2 mb-2 sm:mt-3 sm:mb-2.5 line-clamp-2 text-[12px] sm:text-[14px] font-bold leading-snug tracking-tight text-[#171B2A] dark:text-slate-100 transition-colors duration-200">
              {chapter.title}
            </h2>
          </div>

          {/* Footer Metadata & Action */}
          <div className="flex items-center justify-between gap-1 border-t border-slate-200/70 dark:border-white/[0.07] pt-2 sm:pt-2.5 text-[10px] sm:text-[11px] transition-colors duration-200">
            <span className="font-medium text-[#64748B] dark:text-slate-400 truncate transition-colors">
              {isVideosMode ? (
                <>
                  {videosCount}{" "}
                  <span className="sm:hidden">
                    {videosCount === 1 ? "Lec" : "Lecs"}
                  </span>
                  <span className="hidden sm:inline">
                    {videosCount === 1 ? "Lecture" : "Lectures"}
                  </span>
                </>
              ) : isPptsMode ? (
                `${pptsCount} ${pptsCount === 1 ? "Slide" : "Slides"}`
              ) : isShortNotesMode ? (
                "Short Notes"
              ) : (
                `${chapter.topicsCount} ${chapter.topicsCount === 1 ? "Topic" : "Topics"}`
              )}
            </span>

            <span className="chapter-card-open inline-flex items-center gap-0.5 sm:gap-1 font-semibold text-[#64748B] dark:text-slate-400 shrink-0 transition-colors duration-200">
              <span>{isVideosMode ? "Watch" : "Open"}</span>
              <ArrowRight className="h-2.5 w-2.5 sm:h-3 sm:w-3 transition-transform duration-200 group-hover:translate-x-0.5" />
            </span>
          </div>
        </div>

        {/* Right-Hand Vertical Two-Tone Color Bar (Dynamic per Chapter) */}
        <div className="relative flex w-7 sm:w-10 shrink-0 flex-col self-stretch">
          {/* Subtle fold shadow along seam between card surface & color strip */}
          <span
            aria-hidden
            className="pointer-events-none absolute inset-y-0 left-0 z-10 w-1.5 bg-gradient-to-r from-black/10 to-transparent"
          />

          {/* Top Darker Cap with Crisp Chapter Number */}
          <div className="chapter-strip-cap flex h-8 sm:h-11 items-center justify-center bg-[var(--chapter-cap)] transition-opacity duration-200 group-active:opacity-90">
            <span className="font-mono text-[10.5px] sm:text-xs font-extrabold tracking-tight text-white dark:text-slate-100 tabular-nums">
              {paddedNumber}
            </span>
          </div>

          {/* Companion Lower Color Strip */}
          <div className="chapter-strip-bar flex flex-1 items-end justify-center border-t border-white/15 dark:border-white/10 bg-[var(--chapter-bar)] pb-2.5 transition-opacity duration-200 group-active:opacity-90">
            {isCompleted && (
              <span
                title="Chapter completed"
                className="flex h-4 w-4 items-center justify-center rounded-full bg-white/25 text-white"
              >
                <Check className="h-2.5 w-2.5" strokeWidth={2.75} />
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function ChaptersGridClient({
  subjectId,
  subjectCode,
  subjectName,
  chapters,
  mode = "notes",
}: ChaptersGridClientProps) {
  const progress = useSubjectProgress(subjectId);
  const isVideosMode = mode === "videos";
  const isPptsMode = mode === "ppts";
  const isShortNotesMode = mode === "short-notes";

  return (
    <div className="relative w-full pb-4">
      {/* Minimal Header: Subject Code + Heading */}
      <div className="mb-4">
        <span className="inline-block font-mono text-[11px] font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400">
          {subjectCode}
        </span>
        <h1 className="mt-0.5 text-xl sm:text-[22px] font-extrabold tracking-[-0.025em] text-[#171B2A] dark:text-slate-100">
          {isVideosMode
            ? `${subjectName} Video Lectures`
            : isPptsMode
              ? `${subjectName} Teacher PPTs`
              : isShortNotesMode
                ? `${subjectName} Short Notes`
                : `${subjectName} Chapters`}
        </h1>
      </div>

      {/* Container-Responsive Grid: 2-per-row on Phones, Auto-Fill on >= sm */}
      <div className="grid grid-cols-2 sm:grid-cols-[repeat(auto-fill,minmax(215px,1fr))] auto-rows-fr gap-2.5 sm:gap-4">
        {chapters.map((chapter, index) => {
          const isCompleted = isVideosMode
            ? progress.completedVideoUnits.includes(chapter.unit_number)
            : isPptsMode || isShortNotesMode
              ? false
              : progress.completedNoteUnits.includes(chapter.unit_number);
          const cardHref = `/app/subjects/${subjectId}/${mode}/${chapter.unit_number}`;

          return (
            <Link
              key={chapter.id}
              href={cardHref}
              className="group block h-full rounded-[16px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2 focus-visible:ring-offset-[#F8FAFC] dark:focus-visible:ring-offset-[#11151C]"
            >
              <ChapterCardBody
                chapter={chapter}
                chapterIndex={index}
                subjectId={subjectId}
                isCompleted={isCompleted}
                mode={mode}
              />
            </Link>
          );
        })}
      </div>
    </div>
  );
}
