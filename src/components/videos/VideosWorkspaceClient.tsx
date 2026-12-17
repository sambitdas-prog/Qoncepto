"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, BookOpen, ChevronRight } from "lucide-react";
import type { NoteUnit, Topic } from "@/components/notes/UnitSection";
import { MarkCompletedButton } from "@/components/progress/MarkCompletedButton";
import { FadeHeaderShell } from "@/components/ui/FadeHeaderShell";
import { SecureVideoPlayer } from "./SecureVideoPlayer";

type VideosWorkspaceClientProps = {
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  semesterNumber: number;
  studentId?: string;
  studentName?: string;
  studentEmail?: string;
  unit: NoteUnit;
  topic: Topic;
  previousTopic?: { id: string; topic_number: string; title: string } | null;
  nextTopic: { id: string; topic_number: string; title: string } | null;
  defaultTeacherName: string;
};

function formatReadableDuration(totalSeconds?: number | null): string | null {
  if (!totalSeconds || !Number.isFinite(totalSeconds) || totalSeconds <= 0) {
    return null;
  }
  const safe = Math.floor(totalSeconds);
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) return `${hrs}h ${mins}m`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

function formatChapterTimestamp(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

function getTeacherInitials(name: string): string {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || "")
    .join("");
  return initials || "QF";
}

export function VideosWorkspaceClient({
  subjectId,
  subjectCode,
  subjectName,
  semesterNumber,
  studentId,
  studentName,
  studentEmail,
  unit,
  topic,
  previousTopic = null,
  nextTopic,
  defaultTeacherName,
}: VideosWorkspaceClientProps) {
  const [isTheaterMode, setIsTheaterMode] = useState(false);
  const [seekRequest, setSeekRequest] = useState<{
    timeSeconds: number;
    seq: number;
  } | null>(null);

  const paddedUnitNumber = String(unit.unit_number).padStart(2, "0");
  const teacherName = topic.teacher_name || defaultTeacherName;
  const durationLabel = formatReadableDuration(topic.video_duration_seconds);
  const playlistHref = `/app/subjects/${subjectId}/videos/${unit.unit_number}`;
  const notesHref = `/app/subjects/${subjectId}/notes/${unit.unit_number}?topic=${encodeURIComponent(
    topic.id
  )}`;

  const previousLecture = previousTopic
    ? {
        href: `/app/subjects/${subjectId}/videos/${unit.unit_number}/${previousTopic.id}`,
        title: `${previousTopic.topic_number} ${previousTopic.title}`,
      }
    : null;

  const nextLecture = nextTopic
    ? {
        href: `/app/subjects/${subjectId}/videos/${unit.unit_number}/${nextTopic.id}`,
        title: `${nextTopic.topic_number} ${nextTopic.title}`,
      }
    : null;

  const handleJumpToChapter = (timeSeconds: number) => {
    setSeekRequest((prev) => ({
      timeSeconds,
      seq: (prev?.seq ?? 0) + 1,
    }));
  };

  return (
    <div className="min-h-screen w-full flex flex-col bg-white dark:bg-[#0C1014] text-slate-900 dark:text-slate-100 antialiased">
      {/* A. Minimal Top Navigation Bar (Tablet & Desktop only — fade edge, no solid border) */}
      <FadeHeaderShell surface="white" className="hidden md:block z-30">
        <div className="h-14 px-6 flex items-center justify-between gap-3">
          {/* Left: ← Playlist + Hairline Divider + Quiet Breadcrumb */}
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href={playlistHref}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white transition-colors shrink-0"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Playlist</span>
            </Link>

            <span
              aria-hidden="true"
              className="h-3.5 w-px bg-slate-200 dark:bg-white/12 shrink-0"
            />

            <nav
              aria-label="Breadcrumb"
              className="flex items-center gap-1.5 text-xs min-w-0"
            >
              <Link
                href={`/app/subjects/${subjectId}/videos`}
                className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white truncate max-w-[180px] transition-colors"
              >
                {subjectName}
              </Link>
              <ChevronRight className="h-3.5 w-3.5 text-slate-300 dark:text-slate-600 shrink-0" />
              <Link
                href={playlistHref}
                className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white shrink-0 transition-colors"
              >
                Unit {paddedUnitNumber}
              </Link>
              <ChevronRight className="h-3.5 w-3.5 text-slate-300 dark:text-slate-600 shrink-0" />
              <span className="font-medium text-slate-800 dark:text-slate-100 truncate max-w-[260px]">
                {topic.topic_number} · {topic.video_title || topic.title}
              </span>
            </nav>
          </div>

          {/* Right: Clean Read Notes Shortcut */}
          <div className="flex items-center shrink-0">
            <Link
              href={notesHref}
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.08] hover:text-slate-950 dark:hover:text-white transition-colors"
            >
              <BookOpen className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
              <span>Read Notes</span>
            </Link>
          </div>
        </div>
      </FadeHeaderShell>

      {/* B. Balanced Editorial Watch Layout */}
      <main className="flex-1 w-full px-0 sm:px-6 lg:px-8 pt-0 pb-6 sm:py-8">
        <div
          className={`w-full mx-auto grid grid-cols-1 gap-5 sm:gap-6 lg:gap-8 items-start ${
            isTheaterMode ? "max-w-[1440px]" : "max-w-[1480px] lg:grid-cols-12"
          }`}
        >
          {/* LEFT: 16:9 Cinema Stage */}
          <section
            className={`w-full min-w-0 ${
              isTheaterMode ? "col-span-1" : "lg:col-span-8 xl:col-span-9"
            }`}
          >
            <SecureVideoPlayer
              subjectId={subjectId}
              studentId={studentId}
              studentName={studentName}
              studentEmail={studentEmail}
              unit={unit}
              topic={topic}
              previousLecture={previousLecture}
              nextLecture={nextLecture}
              isTheaterMode={isTheaterMode}
              onToggleTheaterMode={() => setIsTheaterMode((prev) => !prev)}
              seekRequest={seekRequest}
            />
          </section>

          {/* RIGHT: Clean, Flush-Aligned Topic Details Rail */}
          <aside
            aria-label="About this video lecture"
            className={`w-full min-w-0 px-4 sm:px-0 ${
              isTheaterMode
                ? "pt-6 border-t border-slate-200/75 dark:border-white/[0.08] grid grid-cols-1 md:grid-cols-2 gap-8"
                : "lg:col-span-4 xl:col-span-3 flex flex-col"
            }`}
          >
            {/* 1. Topic Overview */}
            <div>
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center flex-wrap gap-x-2 gap-y-1 text-[11px] font-medium text-slate-500 dark:text-slate-400 min-w-0">
                  <span className="font-mono text-slate-800 dark:text-slate-200 font-semibold">
                    {topic.topic_number}
                  </span>
                  <span className="text-slate-300 dark:text-slate-600">·</span>
                  <span>Unit {paddedUnitNumber}</span>
                  {topic.is_important && (
                    <>
                      <span className="text-slate-300 dark:text-slate-600">·</span>
                      <span className="text-amber-700 dark:text-amber-400 font-medium">
                        High Weightage
                      </span>
                    </>
                  )}
                </div>

                {/* Mobile Chapter Notes Shortcut (moved from hidden mobile header) */}
                <Link
                  href={notesHref}
                  aria-label="Open chapter notes"
                  className="md:hidden inline-flex items-center gap-1.5 rounded-lg border border-slate-200/85 dark:border-white/12 bg-white dark:bg-[#161C26] px-2.5 py-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-200 active:bg-slate-50 dark:active:bg-[#1E2636] transition-colors shrink-0"
                >
                  <BookOpen className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
                  <span>Notes</span>
                </Link>
              </div>

              <h1 className="mt-2 text-[17px] font-semibold text-slate-950 dark:text-slate-100 tracking-tight leading-snug">
                {topic.video_title || topic.title}
              </h1>

              {(topic.video_description || topic.summary) && (
                <p className="mt-2.5 text-[13px] leading-relaxed text-slate-600 dark:text-slate-400">
                  {topic.video_description || topic.summary}
                </p>
              )}

              <div className="mt-3.5">
                <MarkCompletedButton
                  subjectId={subjectId}
                  resourceType="video"
                  resourceId={topic.id}
                  hasPublishedContent={Boolean(topic.has_video)}
                  requiresBatch
                  className="w-full"
                />
              </div>

              <dl className="mt-4 pt-4 border-t border-slate-100 dark:border-white/[0.08] grid grid-cols-2 gap-y-2 gap-x-4 text-xs">
                <div>
                  <dt className="text-[11px] text-slate-400 dark:text-slate-500">Subject</dt>
                  <dd className="mt-0.5 font-medium text-slate-700 dark:text-slate-200 truncate">
                    {subjectName}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-slate-400 dark:text-slate-500">Course Code</dt>
                  <dd className="mt-0.5 font-mono text-[11.5px] font-medium text-slate-700 dark:text-slate-200">
                    {subjectCode} · Sem {semesterNumber}
                  </dd>
                </div>
                {durationLabel && (
                  <div>
                    <dt className="text-[11px] text-slate-400 dark:text-slate-500">Duration</dt>
                    <dd className="mt-0.5 font-mono text-[11.5px] font-medium text-slate-700 dark:text-slate-200">
                      {durationLabel}
                    </dd>
                  </div>
                )}
              </dl>
            </div>

            {/* 2. Instructor & Up Next */}
            <div
              className={
                isTheaterMode
                  ? "md:border-l md:border-slate-200/75 dark:md:border-white/[0.08] md:pl-8"
                  : "mt-5 pt-5 border-t border-slate-200/75 dark:border-white/[0.08]"
              }
            >
              <p className="text-[10.5px] font-medium uppercase tracking-wider text-slate-400 dark:text-slate-500">
                Instructor
              </p>

              <div className="mt-2.5 flex items-center gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-900 dark:bg-[#1E2736] text-white text-[11px] font-semibold tracking-wide">
                  {getTeacherInitials(teacherName)}
                </div>
                <div className="min-w-0">
                  <p className="text-[13px] font-semibold text-slate-900 dark:text-slate-100 leading-tight truncate">
                    {teacherName}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 truncate">
                    {subjectName} Faculty
                  </p>
                </div>
              </div>

              {/* Optional Clickable Chapter Timestamps */}
              {topic.video_chapters && topic.video_chapters.length > 0 && (
                <div className="mt-5 pt-5 border-t border-slate-200/75 dark:border-white/[0.08]">
                  <p className="text-[10.5px] font-medium uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-2.5">
                    Chapters
                  </p>
                  <ul className="space-y-1.5">
                    {topic.video_chapters.map((chapter, idx) => (
                      <li key={`${chapter.time_seconds}-${idx}`}>
                        <button
                          type="button"
                          onClick={() =>
                            handleJumpToChapter(chapter.time_seconds)
                          }
                          className="group w-full flex items-baseline gap-2.5 text-left text-xs text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white transition-colors cursor-pointer"
                        >
                          <span className="font-mono text-[11px] font-medium text-slate-400 group-hover:text-slate-900 dark:group-hover:text-amber-300 tabular-nums shrink-0">
                            {formatChapterTimestamp(chapter.time_seconds)}
                          </span>
                          <span className="leading-snug group-hover:underline underline-offset-2">
                            {chapter.title}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Subtle Up Next Link */}
              {nextLecture && (
                <div className="mt-5 pt-5 border-t border-slate-200/75 dark:border-white/[0.08]">
                  <p className="text-[10.5px] font-medium uppercase tracking-wider text-slate-400 dark:text-slate-500">
                    Up Next
                  </p>
                  <Link
                    href={nextLecture.href}
                    className="group mt-2 flex items-center justify-between gap-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:text-slate-950 dark:hover:text-white transition-colors"
                  >
                    <span className="truncate">{nextLecture.title}</span>
                    <ArrowRight className="h-3.5 w-3.5 text-slate-400 group-hover:text-slate-900 dark:group-hover:text-white group-hover:translate-x-0.5 transition-all shrink-0" />
                  </Link>
                </div>
              )}
            </div>
          </aside>
        </div>
      </main>
    </div>
  );
}
