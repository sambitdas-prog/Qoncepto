"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Maximize2,
  PictureInPicture2,
  VideoOff,
} from "lucide-react";
import type { NoteUnit, Topic } from "@/components/notes/UnitSection";
import { useVideoPip } from "./VideoPipContext";

type SecureVideoPlayerProps = {
  subjectId: string;
  studentId?: string;
  studentName?: string;
  studentEmail?: string;
  unit: NoteUnit;
  topic: Topic | null;
  previousLecture?: { href: string; title: string } | null;
  nextLecture?: { href: string; title: string } | null;
  isTheaterMode?: boolean;
  onToggleTheaterMode?: () => void;
  seekRequest?: { timeSeconds: number; seq: number } | null;
};

/**
 * Lightweight inline cinema dock for the single persistent gliding video player.
 * Holds the 16:9 layout slot, unpublished empty state, and PiP restore placeholder
 * without importing `hls.js` (keeping the SSR Worker bundle light).
 */
export function SecureVideoPlayer({
  subjectId,
  studentId,
  studentName = "Student",
  studentEmail = "",
  unit,
  topic,
  previousLecture = null,
  nextLecture = null,
  isTheaterMode = false,
  onToggleTheaterMode,
  seekRequest,
}: SecureVideoPlayerProps) {
  const player = useVideoPip();
  const activateLecture = player?.activateLecture;
  const registerDock = player?.registerDock;
  const unregisterDock = player?.unregisterDock;
  const requestSeek = player?.requestSeek;
  const dockRef = useRef<HTMLDivElement | null>(null);
  const lastSeekSeqRef = useRef<number>(0);
  const onToggleTheaterRef = useRef(onToggleTheaterMode);

  useEffect(() => {
    onToggleTheaterRef.current = onToggleTheaterMode;
  }, [onToggleTheaterMode]);

  const topicId = topic?.id ?? null;
  const topicHasVideo = Boolean(topic?.has_video);
  const topicNumber = topic?.topic_number ?? "";
  const topicTitle = topic?.video_title || topic?.title || "";
  const posterUrl = topic?.video_thumbnail_url ?? null;
  const chapters = topic?.video_chapters ?? null;
  const nextHref = nextLecture?.href ?? null;
  const nextTitle = nextLecture?.title ?? null;

  const isThisTopicInPip = Boolean(
    topicId && player?.lecture?.topicId === topicId && player.mode === "pip"
  );

  // Activate or refresh this lecture in the single persistent player
  useEffect(() => {
    if (!activateLecture || !topicId || !topicHasVideo) return;
    activateLecture({
      subjectId,
      unitId: unit.id,
      unitNumber: unit.unit_number,
      unitTitle: unit.title,
      topicId,
      topicNumber,
      title: topicTitle,
      watchHref: `/app/subjects/${subjectId}/videos/${unit.unit_number}/${topicId}`,
      posterUrl,
      chapters,
      nextLecture:
        nextHref && nextTitle ? { href: nextHref, title: nextTitle } : null,
      studentId,
      studentName,
      studentEmail,
    });
  }, [
    activateLecture,
    subjectId,
    unit.id,
    unit.unit_number,
    unit.title,
    topicId,
    topicHasVideo,
    topicNumber,
    topicTitle,
    posterUrl,
    chapters,
    nextHref,
    nextTitle,
    studentId,
    studentName,
    studentEmail,
  ]);

  // Register the 16:9 inline dock DOM node for the persistent player to glide into
  useEffect(() => {
    const el = dockRef.current;
    if (!registerDock || !unregisterDock || !topicId || !topicHasVideo || !el) {
      return;
    }
    registerDock({
      topicId,
      el,
      isTheaterMode,
      onToggleTheaterMode: () => onToggleTheaterRef.current?.(),
    });
    return () => {
      unregisterDock(topicId, el);
    };
  }, [registerDock, unregisterDock, topicId, topicHasVideo, isTheaterMode]);

  // Forward chapter timestamp jumps to the persistent player
  useEffect(() => {
    if (!requestSeek || !seekRequest || seekRequest.seq === lastSeekSeqRef.current) {
      return;
    }
    lastSeekSeqRef.current = seekRequest.seq;
    requestSeek(seekRequest.timeSeconds);
  }, [requestSeek, seekRequest]);

  if (!topic) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
        <p className="text-sm font-semibold text-slate-600">
          Select a topic from the chapter outline to start watching.
        </p>
      </div>
    );
  }

  if (!topicHasVideo) {
    const notesHref = `/app/subjects/${subjectId}/notes/${unit.unit_number}?topic=${encodeURIComponent(
      topic.id
    )}`;
    const unitPlaylistHref = `/app/subjects/${subjectId}/videos/${unit.unit_number}`;
    const paddedUnit = String(unit.unit_number).padStart(2, "0");

    return (
      <>
        {/* Mobile (< 768px): Dark Cinema Fallback matching Mobile Video Player */}
        <div
          style={{
            backgroundImage:
              "radial-gradient(circle at 50% 38%, rgba(250, 204, 21, 0.10), transparent 65%)",
          }}
          className="md:hidden relative w-full aspect-video rounded-none sm:rounded-2xl bg-[#090B10] overflow-hidden select-none flex flex-col justify-between px-3.5 py-3 text-white"
        >
          {/* Top Metadata Pill */}
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[10px] font-medium uppercase tracking-wider text-white/65">
              Unit {paddedUnit} · Topic {topic.topic_number}
            </span>
            <span className="rounded-full bg-white/[0.08] border border-white/[0.12] px-2 py-0.5 text-[10px] font-medium text-[#FEF08A]">
              Coming Soon
            </span>
          </div>

          {/* Center Message */}
          <div className="flex flex-col items-center text-center px-2">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-black/50 backdrop-blur-md border border-[#FACC15]/30 ring-1 ring-[#FACC15]/20 text-[#FACC15]">
              <VideoOff className="h-4 w-4" />
            </div>
            <h2 className="mt-2 text-sm font-semibold tracking-tight text-white">
              Video lecture not published yet
            </h2>
            <p className="mt-0.5 text-[11px] leading-snug text-white/65 max-w-[260px]">
              You can study the chapter notes in the meantime.
            </p>
          </div>

          {/* Bottom Single-Row Controls */}
          <div className="flex items-center justify-center gap-2">
            {previousLecture ? (
              <Link
                href={previousLecture.href}
                title={previousLecture.title}
                className="inline-flex items-center gap-1 rounded-full bg-white/10 active:bg-white/20 border border-white/[0.14] px-3 py-1.5 text-[11px] font-medium text-white/90 transition-colors"
              >
                <ArrowLeft className="h-3 w-3" />
                <span>Prev</span>
              </Link>
            ) : (
              <Link
                href={unitPlaylistHref}
                className="inline-flex items-center gap-1 rounded-full bg-white/10 active:bg-white/20 border border-white/[0.14] px-3 py-1.5 text-[11px] font-medium text-white/90 transition-colors"
              >
                <ArrowLeft className="h-3 w-3" />
                <span>Playlist</span>
              </Link>
            )}

            <Link
              href={notesHref}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#FACC15] active:bg-[#FDE047] px-3.5 py-1.5 text-[11px] font-semibold text-slate-950 transition-colors"
            >
              <BookOpen className="h-3.5 w-3.5" />
              <span>Open Notes</span>
            </Link>

            {nextLecture && (
              <Link
                href={nextLecture.href}
                title={nextLecture.title}
                className="inline-flex items-center gap-1 rounded-full bg-white/10 active:bg-white/20 border border-white/[0.14] px-3 py-1.5 text-[11px] font-medium text-white/90 transition-colors"
              >
                <span>Next</span>
                <ArrowRight className="h-3 w-3" />
              </Link>
            )}
          </div>
        </div>

        {/* Tablet & Desktop (>= 768px): Original Editorial Fallback */}
        <div className="hidden md:flex relative w-full aspect-video min-h-[280px] rounded-xl bg-[#F4F5F7] dark:bg-[#11151C] border border-slate-200/85 dark:border-white/[0.08] flex-col items-center justify-center px-6 py-8 text-center">
          <div className="max-w-sm flex flex-col items-center">
            <div className="flex items-center gap-2 font-mono text-[11px] font-medium uppercase tracking-wider text-slate-400 dark:text-slate-500">
              <span>Unit {paddedUnit}</span>
              <span className="text-slate-300 dark:text-slate-600">/</span>
              <span>Topic {topic.topic_number}</span>
            </div>

            <h2 className="mt-2.5 text-base sm:text-lg font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              Video lecture not published yet
            </h2>

            <p className="mt-1.5 text-[13px] leading-relaxed text-slate-500 dark:text-slate-400">
              This session hasn&apos;t been uploaded yet. You can study the
              chapter notes in the meantime.
            </p>

            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              <Link
                href={notesHref}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-[#FACC15] hover:bg-slate-800 dark:hover:bg-[#FDE047] px-3.5 py-2 text-xs font-medium text-white dark:text-slate-950 transition-colors"
              >
                <BookOpen className="h-3.5 w-3.5" />
                <span>Open Notes</span>
              </Link>

              {previousLecture ? (
                <Link
                  href={previousLecture.href}
                  title={previousLecture.title}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-white/12 bg-white dark:bg-[#161C26] hover:border-slate-300 dark:hover:border-white/25 hover:text-slate-950 dark:hover:text-white px-3.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 transition-colors"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>Previous Lecture</span>
                </Link>
              ) : (
                <Link
                  href={unitPlaylistHref}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-white/12 bg-white dark:bg-[#161C26] hover:border-slate-300 dark:hover:border-white/25 hover:text-slate-950 dark:hover:text-white px-3.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 transition-colors"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>All Lectures</span>
                </Link>
              )}

              {nextLecture && (
                <Link
                  href={nextLecture.href}
                  title={nextLecture.title}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-white/12 bg-white dark:bg-[#161C26] hover:border-slate-300 dark:hover:border-white/25 hover:text-slate-950 dark:hover:text-white px-3.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 transition-colors"
                >
                  <span>Next Topic</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              )}
            </div>
          </div>
        </div>
      </>
    );
  }

  return (
    <div className="w-full">
      <div
        ref={dockRef}
        className="relative w-full aspect-video rounded-none sm:rounded-2xl bg-[#090B10] overflow-hidden select-none sm:ring-1 sm:ring-slate-900/15 sm:shadow-[0_18px_48px_-14px_rgba(15,23,42,0.35)]"
      >
        {isThisTopicInPip && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#090B10] px-6 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FACC15]/15 border border-[#FACC15]/30 text-[#FACC15]">
              <PictureInPicture2 className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-white">
                Playing in Picture-in-Picture
              </p>
              <p className="mt-1 text-xs text-slate-400 max-w-xs">
                Drag or resize the floating player while you browse notes or
                other pages.
              </p>
            </div>
            <button
              type="button"
              onClick={() => player?.restoreToInline(topic.id)}
              className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-white hover:bg-[#FEF08A] px-4 py-2 text-xs font-bold text-slate-950 transition-colors cursor-pointer"
            >
              <Maximize2 className="h-3.5 w-3.5" />
              <span>Restore Here</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
