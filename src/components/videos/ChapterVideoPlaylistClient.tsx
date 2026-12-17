"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  GraduationCap,
  Play,
  PlayCircle,
  Video,
} from "lucide-react";
import type { NoteUnit, Topic } from "@/components/notes/UnitSection";
import {
  useIsBatchProgress,
  useResourceCompleted,
} from "@/lib/academic/progress-store";
import { getChapterAccentPalette } from "@/lib/notes/chapter-colors";
import { useAppTheme } from "@/components/theme/AppThemeProvider";

function VideoTopicCompletedBadge({
  topicId,
  compact = false,
}: {
  topicId: string;
  compact?: boolean;
}) {
  const isBatch = useIsBatchProgress();
  const isDone = useResourceCompleted("video", topicId);
  if (!isBatch || !isDone) return null;

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full bg-emerald-500/12 dark:bg-emerald-500/18 border border-emerald-500/30 font-semibold text-emerald-700 dark:text-emerald-300 ${
        compact ? "px-1.5 py-0.5 text-[9.5px]" : "px-2 py-0.5 text-[10px]"
      }`}
    >
      <CheckCircle2 className={compact ? "h-2.5 w-2.5" : "h-3 w-3"} />
      <span>Completed</span>
    </span>
  );
}

type ChapterVideoPlaylistClientProps = {
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  semesterNumber: number;
  unit: NoteUnit;
  unitIndex: number;
  topics: Topic[];
  defaultTeacherName: string;
};

function formatDurationBadge(totalSeconds?: number | null): string | null {
  if (!totalSeconds || !Number.isFinite(totalSeconds) || totalSeconds <= 0) {
    return null;
  }
  const safe = Math.floor(totalSeconds);
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

function formatTotalRuntime(totalSeconds: number): string | null {
  if (totalSeconds <= 0) return null;
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.max(1, Math.round((totalSeconds % 3600) / 60));
  if (hrs > 0) return `${hrs}h ${mins}m`;
  return `${mins}m`;
}

export function ChapterVideoPlaylistClient({
  subjectId,
  subjectCode,
  subjectName,
  semesterNumber,
  unit,
  unitIndex,
  topics,
  defaultTeacherName,
}: ChapterVideoPlaylistClientProps) {
  const { resolvedTheme } = useAppTheme();
  const isDark = resolvedTheme === "dark";
  const paddedUnitNumber = String(unit.unit_number).padStart(2, "0");
  const palette = getChapterAccentPalette(unitIndex, unit.unit_number, subjectId);

  const [failedHeroUrl, setFailedHeroUrl] = useState<string | null>(null);
  const [failedTopicThumbs, setFailedTopicThumbs] = useState<
    Record<string, boolean>
  >({});
  const [mobileDescExpanded, setMobileDescExpanded] = useState(false);

  const readyTopics = topics.filter((t) => Boolean(t.has_video));
  const firstPlayableTopic = readyTopics[0] ?? null;

  // Priority: Studio playlist hero thumbnail on unit -> first topic's Studio video thumbnail -> bright editorial fallback
  const candidateHeroThumbnailUrl =
    unit.thumbnail_url ||
    readyTopics.find((t) => Boolean(t.video_thumbnail_url))?.video_thumbnail_url ||
    topics.find((t) => Boolean(t.video_thumbnail_url))?.video_thumbnail_url ||
    null;

  const activeHeroThumbnailUrl =
    candidateHeroThumbnailUrl && candidateHeroThumbnailUrl !== failedHeroUrl
      ? candidateHeroThumbnailUrl
      : null;

  const totalDurationSeconds = topics.reduce(
    (sum, t) => sum + (t.video_duration_seconds ?? 0),
    0
  );
  const runtimeLabel = formatTotalRuntime(totalDurationSeconds);
  const readyPercent =
    topics.length > 0 ? Math.round((readyTopics.length / topics.length) * 100) : 0;
  const chapterDescription =
    unit.syllabus_text ||
    `Complete topic-by-topic video lectures for ${unit.title}, mapped to your Semester ${semesterNumber} ${subjectName} curriculum.`;
  const chapterNotesHref = `/app/subjects/${subjectId}/notes/${unit.unit_number}`;

  return (
    <>
      {/* =================================================================== */}
      {/* MOBILE (< 768px): YouTube-Inspired Compact Playlist Layout          */}
      {/* =================================================================== */}
      <div className="md:hidden w-full min-h-[calc(100dvh-4rem)] pb-12">
        {/* Top Ambient Chapter Header */}
        <div
          style={{
            background: isDark
              ? `linear-gradient(180deg, rgb(${palette.glowRgb} / 0.14) 0%, rgba(17, 21, 28, 0.65) 68%, transparent 100%)`
              : `linear-gradient(180deg, ${palette.hoverBgHex} 0%, rgba(248, 250, 252, 0.55) 68%, transparent 100%)`,
          }}
          className="px-4 pt-4 pb-5"
        >
          {/* 16:9 Hero Thumbnail */}
          <div className="relative w-full aspect-video rounded-2xl overflow-hidden bg-slate-950 shadow-[0_12px_30px_-10px_rgba(15,23,42,0.18)] ring-1 ring-slate-900/[0.08]">
            {activeHeroThumbnailUrl ? (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={activeHeroThumbnailUrl}
                  alt={unit.title}
                  onError={() => setFailedHeroUrl(activeHeroThumbnailUrl)}
                  className="h-full w-full object-cover object-center"
                />
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/60 via-black/10 to-transparent" />
                <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between gap-2">
                  <span className="rounded-md bg-black/65 backdrop-blur-sm px-2 py-0.5 font-mono text-[10px] font-semibold text-white/95">
                    Unit {paddedUnitNumber} · {subjectCode}
                  </span>
                  <span className="rounded-md bg-black/65 backdrop-blur-sm px-2 py-0.5 font-mono text-[10px] font-semibold text-[#FEF08A]">
                    Sem {semesterNumber}
                  </span>
                </div>
              </>
            ) : (
              <div
                style={{
                  background: `radial-gradient(circle at 80% 22%, rgb(${palette.glowRgb} / 0.35) 0%, transparent 56%), radial-gradient(circle at 18% 82%, rgba(250, 204, 21, 0.22) 0%, transparent 54%), linear-gradient(145deg, #111827 0%, #171B2A 58%, #0F172A 100%)`,
                }}
                className="absolute inset-0 flex flex-col justify-between p-4 text-white"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-full bg-white/10 border border-white/15 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-white/90 backdrop-blur-xs">
                    Unit {paddedUnitNumber} · {subjectCode}
                  </span>
                  <span className="rounded-full bg-[#FACC15]/15 border border-[#FACC15]/30 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#FEF08A]">
                    Sem {semesterNumber}
                  </span>
                </div>
                <div>
                  <p className="text-[11px] font-medium text-white/65 truncate">
                    {subjectName}
                  </p>
                  <p className="mt-0.5 text-lg font-extrabold tracking-tight text-white leading-snug line-clamp-2">
                    {unit.title}
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Chapter Title & Faculty Meta */}
          <div className="mt-3.5">
            <h1 className="text-[20px] font-extrabold tracking-tight text-slate-900 dark:text-slate-100 leading-snug">
              {unit.title}
            </h1>

            <div className="mt-1.5 flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
              <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-900 dark:bg-[#1E2736] text-white">
                <GraduationCap className="h-3 w-3" />
              </span>
              <span className="truncate">
                {subjectName} · {defaultTeacherName}
              </span>
            </div>

            <div className="mt-1.5 flex items-center flex-wrap gap-x-1.5 gap-y-0.5 text-[11.5px] text-slate-500 dark:text-slate-400 tabular-nums">
              <span>
                {readyTopics.length} of {topics.length}{" "}
                {topics.length === 1 ? "lecture" : "lectures"} ready
              </span>
              {runtimeLabel && (
                <>
                  <span className="text-slate-300 dark:text-slate-600">·</span>
                  <span>{runtimeLabel}</span>
                </>
              )}
              <span className="text-slate-300 dark:text-slate-600">·</span>
              <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
                Unit {paddedUnitNumber}
              </span>
            </div>

            {/* Slim Readiness Bar */}
            {topics.length > 0 && (
              <div className="mt-2.5 h-1 w-full rounded-full bg-slate-200/80 dark:bg-white/10 overflow-hidden">
                <div
                  style={{ width: `${readyPercent}%` }}
                  className="h-full rounded-full bg-gradient-to-r from-[#F59E0B] to-[#FACC15]"
                />
              </div>
            )}

            {/* Compact Expandable Syllabus Description */}
            <div className="mt-2.5">
              <p
                className={`text-xs leading-relaxed text-slate-600 dark:text-slate-400 ${
                  mobileDescExpanded ? "" : "line-clamp-2"
                }`}
              >
                {chapterDescription}
              </p>
              {chapterDescription.length > 90 && (
                <button
                  type="button"
                  onClick={() => setMobileDescExpanded((v) => !v)}
                  className="mt-0.5 text-[11px] font-semibold text-slate-800 dark:text-slate-200 cursor-pointer"
                >
                  {mobileDescExpanded ? "Show less" : "...more"}
                </button>
              )}
            </div>

            {/* Action Row: Wide Primary Watch Pill + Chapter Notes Button */}
            <div className="mt-4 flex items-center gap-2.5">
              {firstPlayableTopic ? (
                <Link
                  href={`/app/subjects/${subjectId}/videos/${unit.unit_number}/${firstPlayableTopic.id}`}
                  className="flex-1 h-10 rounded-full bg-slate-950 dark:bg-[#FACC15] active:bg-slate-800 dark:active:bg-[#FDE047] px-5 inline-flex items-center justify-center gap-2 text-xs font-bold text-[#FEF08A] dark:text-slate-950 shadow-[0_8px_20px_-8px_rgba(15,23,42,0.45)] transition-transform active:scale-[0.98]"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  <span>Watch Lecture</span>
                </Link>
              ) : (
                <span className="flex-1 h-10 rounded-full bg-slate-100 dark:bg-[#161C26] border border-slate-200/85 dark:border-white/10 px-5 inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-400 dark:text-slate-500">
                  <Clock className="h-3.5 w-3.5" />
                  <span>Coming Soon</span>
                </span>
              )}

              <Link
                href={chapterNotesHref}
                aria-label="Open chapter notes"
                className="h-10 px-4 rounded-full bg-white dark:bg-[#161C26] active:bg-slate-50 dark:active:bg-[#1E2636] border border-slate-200/90 dark:border-white/12 text-slate-800 dark:text-slate-100 shadow-2xs inline-flex items-center justify-center gap-1.5 text-xs font-semibold shrink-0 transition-colors"
              >
                <BookOpen className="h-3.5 w-3.5 text-slate-600 dark:text-slate-300" />
                <span>Notes</span>
              </Link>
            </div>
          </div>
        </div>

        {/* Horizontal Lecture Rows */}
        <section
          aria-label="Chapter video lectures"
          className="px-4 border-t border-slate-200/70 dark:border-white/[0.08]"
        >
          {topics.length === 0 ? (
            <div className="my-6 rounded-2xl border border-dashed border-slate-300 dark:border-white/15 bg-white dark:bg-[#11151C] py-12 px-5 text-center">
              <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 dark:bg-white/[0.08] text-slate-500 dark:text-slate-400">
                <Video className="h-4 w-4" />
              </div>
              <h3 className="mt-3 text-sm font-bold text-slate-900 dark:text-slate-100">
                No topics listed yet
              </h3>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Video lectures for this chapter will appear here once published.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-white/[0.07]">
              {topics.map((topic) => {
                const hasVideo = Boolean(topic.has_video);
                const durationBadge = formatDurationBadge(
                  topic.video_duration_seconds
                );
                const teacher = topic.teacher_name || defaultTeacherName;
                const watchHref = `/app/subjects/${subjectId}/videos/${unit.unit_number}/${topic.id}`;
                const showTopicThumb =
                  Boolean(topic.video_thumbnail_url) &&
                  !failedTopicThumbs[topic.id];

                return (
                  <Link
                    key={topic.id}
                    href={watchHref}
                    className="flex items-start gap-3 py-3 active:bg-slate-50/90 dark:active:bg-white/[0.04] transition-colors"
                  >
                    {/* Compact 16:9 Left Thumbnail */}
                    <div className="relative w-[144px] aspect-video rounded-xl overflow-hidden shrink-0 bg-slate-950 ring-1 ring-slate-900/10">
                      {showTopicThumb && topic.video_thumbnail_url ? (
                        <>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={topic.video_thumbnail_url}
                            alt={topic.video_title || topic.title}
                            loading="lazy"
                            onError={() =>
                              setFailedTopicThumbs((prev) => ({
                                ...prev,
                                [topic.id]: true,
                              }))
                            }
                            className="h-full w-full object-cover"
                          />
                          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-transparent" />
                        </>
                      ) : (
                        <div
                          style={{
                            background: hasVideo
                              ? `radial-gradient(circle at 22% 22%, ${palette.capHex}66, transparent 58%), linear-gradient(135deg, #0f172a 0%, #1e293b 65%, #111827 100%)`
                              : "linear-gradient(135deg, #1e293b 0%, #0f172a 100%)",
                          }}
                          className="absolute inset-0 flex flex-col justify-between p-2"
                        >
                          <div className="flex items-center justify-between">
                            <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[9.5px] font-bold text-white/85">
                              {topic.topic_number}
                            </span>
                            {hasVideo && (
                              <span className="h-1.5 w-1.5 rounded-full bg-[#FACC15]" />
                            )}
                          </div>
                          <div className="flex items-center justify-center">
                            <span
                              className={`flex h-7 w-7 items-center justify-center rounded-full ${
                                hasVideo
                                  ? "bg-black/50 border border-white/60 text-white"
                                  : "bg-black/45 border border-white/20 text-white/50"
                              }`}
                            >
                              {hasVideo ? (
                                <Play className="h-3 w-3 fill-current translate-x-[0.5px]" />
                              ) : (
                                <Clock className="h-3 w-3" />
                              )}
                            </span>
                          </div>
                          <span className="text-[9px] font-medium text-white/45 truncate">
                            {subjectCode}
                          </span>
                        </div>
                      )}

                      {/* Bottom-Right Duration / Status Badge */}
                      <span className="absolute bottom-1.5 right-1.5 rounded bg-black/80 px-1.5 py-0.5 font-mono text-[9.5px] font-bold text-white tabular-nums leading-none">
                        {durationBadge ?? (hasVideo ? "HD" : "Soon")}
                      </span>
                    </div>

                    {/* Right Lecture Title & Meta */}
                    <div className="flex-1 min-w-0 pt-0.5">
                      <h2 className="text-[13.5px] font-semibold text-slate-900 dark:text-slate-100 leading-snug line-clamp-2">
                        {topic.video_title || topic.title}
                      </h2>
                      <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        Topic {topic.topic_number} · {teacher}
                      </p>
                      <div className="mt-0.5 flex items-center gap-2">
                        <p
                          className={`text-[10.5px] font-medium ${
                            hasVideo ? "text-amber-700 dark:text-amber-400" : "text-slate-400 dark:text-slate-500"
                          }`}
                        >
                          {hasVideo ? "Ready to watch" : "Coming soon"}
                        </p>
                        {hasVideo && (
                          <VideoTopicCompletedBadge topicId={topic.id} compact />
                        )}
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* =================================================================== */}
      {/* TABLET / DESKTOP (>= 768px): Original Split Playlist Layout         */}
      {/* =================================================================== */}
      <div className="hidden md:block relative mx-auto max-w-[1560px] w-full px-4 sm:px-6 lg:px-8 lg:h-[calc(100dvh-4.25rem)] lg:overflow-hidden">
        {/* Two-Column Split Layout:
            Left = Independently Scrollable Lecture Rows
            Right = Static, Vertically Center-Aligned Bright Hero Card */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 lg:gap-8 lg:h-full items-start">
          {/* ============================================================ */}
          {/* LEFT COLUMN (~65%): Scrollable Row-Wise Video Thumbnails     */}
          {/* ============================================================ */}
          <section className="order-2 lg:order-1 lg:col-span-7 xl:col-span-8 lg:h-full lg:overflow-y-auto lg:pr-2 py-6 sm:py-8 flex flex-col gap-4 min-w-0">
          {/* List Header */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-1 border-b border-slate-200/75 dark:border-white/[0.08]">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-widest text-slate-400 dark:text-slate-500">
                Lecture Playlist
              </span>
              <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-slate-100 tracking-tight">
                {topics.length} {topics.length === 1 ? "Topic" : "Topics"} in Unit{" "}
                {paddedUnitNumber}
              </h2>
            </div>

            <div className="inline-flex items-center gap-2 rounded-full bg-white dark:bg-[#161C26] border border-slate-200/80 dark:border-white/10 px-3.5 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 shadow-2xs">
              <PlayCircle className="h-3.5 w-3.5 text-amber-500" />
              <span>
                {readyTopics.length} of {topics.length} Ready
              </span>
            </div>
          </div>

          {topics.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-slate-300 dark:border-white/15 bg-white dark:bg-[#11151C] py-16 px-6 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 dark:bg-white/[0.08] text-slate-500 dark:text-slate-400">
                <Video className="h-5 w-5" />
              </div>
              <h3 className="mt-4 text-base font-bold text-slate-900 dark:text-slate-100">
                No topics listed yet
              </h3>
              <p className="mt-1 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                Video lectures for this chapter will appear here as soon as they
                are published.
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-3 pb-10">
              {topics.map((topic, idx) => {
                const hasVideo = Boolean(topic.has_video);
                const durationBadge = formatDurationBadge(
                  topic.video_duration_seconds
                );
                const teacher = topic.teacher_name || defaultTeacherName;
                const watchHref = `/app/subjects/${subjectId}/videos/${unit.unit_number}/${topic.id}`;
                const showTopicThumb =
                  Boolean(topic.video_thumbnail_url) &&
                  !failedTopicThumbs[topic.id];

                return (
                  <Link
                    key={topic.id}
                    href={watchHref}
                    className="group relative flex flex-col sm:flex-row items-stretch gap-3.5 sm:gap-4 rounded-2xl bg-white dark:bg-[#11151C] p-3 sm:p-3.5 border border-slate-200/80 dark:border-white/[0.08] shadow-[0_4px_18px_-6px_rgba(15,23,42,0.05)] dark:shadow-none hover:shadow-[0_14px_30px_-10px_rgba(15,23,42,0.12)] dark:hover:bg-[#161C26] hover:border-slate-300/90 dark:hover:border-white/18 hover:-translate-y-0.5 transition-all duration-200"
                  >
                    {/* Index Number (Desktop) */}
                    <span className="hidden sm:flex w-6 shrink-0 items-center justify-center font-mono text-xs font-bold text-slate-400 dark:text-slate-500 group-hover:text-slate-800 dark:group-hover:text-slate-200 tabular-nums transition-colors">
                      {String(idx + 1).padStart(2, "0")}
                    </span>

                    {/* 16:9 Topic Video Thumbnail (Studio Thumbnail -> Clean Placeholder) */}
                    <div className="relative w-full sm:w-52 md:w-56 xl:w-60 aspect-video self-center rounded-xl overflow-hidden shrink-0 bg-slate-950 ring-1 ring-slate-900/10">
                      {showTopicThumb && topic.video_thumbnail_url ? (
                        <>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={topic.video_thumbnail_url}
                            alt={topic.video_title || topic.title}
                            loading="lazy"
                            onError={() =>
                              setFailedTopicThumbs((prev) => ({
                                ...prev,
                                [topic.id]: true,
                              }))
                            }
                            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/10 to-transparent" />
                        </>
                      ) : (
                        <div
                          style={{
                            background: hasVideo
                              ? `radial-gradient(circle at 20% 20%, ${palette.capHex}66, transparent 58%), linear-gradient(135deg, #0f172a 0%, #1e293b 60%, #111827 100%)`
                              : "linear-gradient(135deg, #1e293b 0%, #0f172a 100%)",
                          }}
                          className="absolute inset-0 flex flex-col justify-between p-2.5"
                        >
                          <div className="flex items-center justify-between">
                            <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white/85 backdrop-blur-xs">
                              {topic.topic_number}
                            </span>
                            {hasVideo && (
                              <span className="h-2 w-2 rounded-full bg-[#FACC15] shadow-[0_0_8px_rgba(250,204,21,0.9)]" />
                            )}
                          </div>
                          <span className="text-[10px] font-semibold text-white/55 truncate">
                            {subjectCode} · Unit {paddedUnitNumber}
                          </span>
                        </div>
                      )}

                      {/* Center Play Medallion */}
                      <div className="absolute inset-0 flex items-center justify-center">
                        <span
                          className={`flex h-11 w-11 items-center justify-center rounded-full backdrop-blur-sm transition-all duration-200 ${
                            hasVideo
                              ? "bg-black/55 border border-white/75 text-white group-hover:bg-[#FACC15] group-hover:border-[#FACC15] group-hover:text-slate-950 group-hover:scale-110 shadow-md"
                              : "bg-black/50 border border-white/25 text-white/55"
                          }`}
                        >
                          {hasVideo ? (
                            <Play className="h-[18px] w-[18px] fill-current translate-x-[1px]" />
                          ) : (
                            <Clock className="h-[18px] w-[18px]" />
                          )}
                        </span>
                      </div>

                      {/* Bottom-Right Duration / Status Badge */}
                      <span className="absolute bottom-2 right-2 rounded-md bg-black/80 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white tabular-nums">
                        {durationBadge ?? (hasVideo ? "HD" : "Soon")}
                      </span>
                    </div>

                    {/* Row Metadata */}
                    <div className="flex-1 min-w-0 flex flex-col justify-between py-0.5">
                      <div>
                        <div className="flex items-center gap-2 mb-1.5">
                          <span
                            className={`font-mono text-[10.5px] font-bold px-2.5 py-0.5 rounded-full border ${
                              hasVideo
                                ? "bg-amber-50 dark:bg-amber-500/15 border-amber-200/80 dark:border-amber-400/35 text-amber-800 dark:text-amber-300"
                                : "bg-slate-100 dark:bg-white/[0.06] border-slate-200/70 dark:border-white/10 text-slate-500 dark:text-slate-400"
                            }`}
                          >
                            Topic {topic.topic_number}
                          </span>
                          {hasVideo && (
                            <VideoTopicCompletedBadge topicId={topic.id} />
                          )}
                        </div>

                        <h3 className="text-sm sm:text-[15px] font-bold text-slate-900 dark:text-slate-100 group-hover:text-slate-950 dark:group-hover:text-white leading-snug line-clamp-2">
                          {topic.video_title || topic.title}
                        </h3>

                        {(topic.video_description || topic.summary) && (
                          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">
                            {topic.video_description || topic.summary}
                          </p>
                        )}
                      </div>

                      <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="inline-flex items-center gap-1.5 font-medium truncate">
                          <GraduationCap className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500 shrink-0" />
                          <span className="truncate">{teacher}</span>
                        </span>

                        <span className="inline-flex items-center gap-1 font-semibold text-slate-600 dark:text-slate-300 group-hover:text-amber-700 dark:group-hover:text-amber-400 shrink-0 transition-colors">
                          <span>{hasVideo ? "Watch" : "Preview"}</span>
                          <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
                        </span>
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </section>

        {/* ============================================================ */}
        {/* RIGHT COLUMN (~35%): Static, Vertically Centered Bright Hero */}
        {/* ============================================================ */}
        <aside className="order-1 lg:order-2 lg:col-span-5 xl:col-span-4 lg:h-full lg:flex lg:items-center lg:justify-center pt-6 sm:pt-8 lg:py-6">
          <div className="relative w-full min-h-[540px] sm:min-h-[580px] lg:h-[min(640px,calc(100dvh-8.5rem))] rounded-[28px] overflow-hidden bg-white dark:bg-[#11151C] border border-slate-200/85 dark:border-white/[0.09] shadow-[0_24px_60px_-18px_rgba(15,23,42,0.14)] dark:shadow-[0_24px_60px_-18px_rgba(0,0,0,0.65)] flex flex-col justify-between">
            {/* Upper Embedded Playlist Hero Thumbnail (Uploaded from Qoncepto Studio) */}
            {activeHeroThumbnailUrl ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={activeHeroThumbnailUrl}
                alt={unit.title}
                onError={() => setFailedHeroUrl(activeHeroThumbnailUrl)}
                className="absolute inset-0 h-full w-full object-cover object-center"
              />
            ) : (
              <div
                aria-hidden="true"
                style={{
                  background: isDark
                    ? `radial-gradient(circle at 76% 24%, rgb(${palette.glowRgb} / 0.34) 0%, transparent 56%), radial-gradient(circle at 22% 28%, rgba(250, 204, 21, 0.2) 0%, transparent 56%), linear-gradient(160deg, #161D29 0%, #11151C 52%, #0C1014 100%)`
                    : `radial-gradient(circle at 76% 24%, rgb(${palette.glowRgb} / 0.32) 0%, transparent 56%), radial-gradient(circle at 22% 28%, rgba(250, 204, 21, 0.24) 0%, transparent 56%), radial-gradient(circle at 55% 58%, rgb(${palette.glowRgb} / 0.16) 0%, transparent 54%), linear-gradient(160deg, ${palette.hoverBgHex} 0%, #F8FAFC 48%, #FFFFFF 100%)`,
                }}
                className="absolute inset-0"
              />
            )}

            {/* Progressive Soft-Blur Veil over the Lower Section */}
            <div
              aria-hidden="true"
              style={{
                maskImage:
                  "linear-gradient(to bottom, transparent 36%, black 70%)",
                WebkitMaskImage:
                  "linear-gradient(to bottom, transparent 36%, black 70%)",
              }}
              className="pointer-events-none absolute inset-0 backdrop-blur-xl"
            />

            {/* Theme-Matched Bottom Melt */}
            <div
              aria-hidden="true"
              style={{
                background: isDark
                  ? "linear-gradient(to top, rgba(17,21,28,0.99) 0%, rgba(17,21,28,0.94) 34%, rgba(17,21,28,0.68) 60%, rgba(17,21,28,0.16) 82%, rgba(17,21,28,0) 100%)"
                  : "linear-gradient(to top, rgba(255,255,255,0.99) 0%, rgba(255,255,255,0.94) 34%, rgba(255,255,255,0.62) 60%, rgba(255,255,255,0.12) 82%, rgba(255,255,255,0) 100%)",
              }}
              className="pointer-events-none absolute inset-0"
            />

            {/* Top Floating Frosted Badges */}
            <div className="relative z-10 p-5 sm:p-6 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/85 dark:bg-[#0C1014]/80 border border-slate-200/80 dark:border-white/15 px-3 py-1 text-[11px] font-semibold text-slate-800 dark:text-slate-100 backdrop-blur-md shadow-2xs">
                <span className="font-mono">Unit {paddedUnitNumber}</span>
                <span className="text-slate-300 dark:text-slate-500">·</span>
                <span>{subjectCode}</span>
              </span>
              <span className="rounded-full bg-white/85 dark:bg-[#0C1014]/80 border border-amber-200/90 dark:border-amber-400/35 px-3 py-1 text-[10.5px] font-bold text-amber-800 dark:text-amber-300 backdrop-blur-md shadow-2xs">
                Sem {semesterNumber}
              </span>
            </div>

            {/* Bottom Overlaid Chapter Info & Action Row */}
            <div className="relative z-10 mt-auto p-6 sm:p-7 pt-20 flex flex-col gap-3.5">
              <div>
                <p className="text-[11.5px] font-semibold tracking-wide text-amber-700 dark:text-amber-400">
                  {subjectName} · {defaultTeacherName}
                </p>
                <h1 className="mt-1 text-2xl sm:text-[28px] font-extrabold tracking-tight text-slate-900 dark:text-slate-100 leading-tight">
                  {unit.title}
                </h1>
                <p className="mt-2 text-xs sm:text-[13.5px] leading-relaxed text-slate-600 dark:text-slate-400 line-clamp-3">
                  {unit.syllabus_text ||
                    `Complete topic-by-topic video lectures for ${unit.title}, mapped to your Semester ${semesterNumber} ${subjectName} curriculum.`}
                </p>
              </div>

              {/* Bottom Stats + Primary Watch CTA Row */}
              <div className="mt-2 pt-3.5 border-t border-slate-200/85 dark:border-white/10 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                  <span className="inline-flex items-center gap-1.5 tabular-nums">
                    <PlayCircle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                    <span>
                      {readyTopics.length}/{topics.length}
                    </span>
                  </span>
                  {runtimeLabel && (
                    <span className="inline-flex items-center gap-1.5 tabular-nums text-slate-500 dark:text-slate-400">
                      <Clock className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
                      <span>{runtimeLabel}</span>
                    </span>
                  )}
                  <Link
                    href={`/app/subjects/${subjectId}/notes/${unit.unit_number}`}
                    title="Read Chapter Study Notes"
                    aria-label="Read Chapter Study Notes"
                    className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white transition-colors"
                  >
                    <BookOpen className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Notes</span>
                  </Link>
                </div>

                {firstPlayableTopic ? (
                  <Link
                    href={`/app/subjects/${subjectId}/videos/${unit.unit_number}/${firstPlayableTopic.id}`}
                    className="inline-flex items-center gap-2 rounded-full bg-slate-950 dark:bg-[#FACC15] hover:bg-slate-800 dark:hover:bg-[#FDE047] px-5 py-2.5 text-xs sm:text-[13px] font-bold text-[#FEF08A] dark:text-slate-950 shadow-[0_10px_24px_-8px_rgba(15,23,42,0.4)] transition-all active:scale-95 shrink-0"
                  >
                    <span>Watch</span>
                    <Play className="h-3.5 w-3.5 fill-current" />
                  </Link>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 dark:bg-white/[0.06] border border-slate-200/80 dark:border-white/10 px-4 py-2 text-xs font-semibold text-slate-400 dark:text-slate-500 shrink-0">
                    <Clock className="h-3.5 w-3.5" />
                    <span>Soon</span>
                  </span>
                )}
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
    </>
  );
}
