"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ChevronRight,
  PanelLeft,
  Star,
  Video,
  X,
} from "lucide-react";
import { TopicReaderWorkspace } from "./TopicReaderWorkspace";
import type { NoteUnit, Topic } from "./UnitSection";

type NotesWorkspaceClientProps = {
  subjectId: string;
  subjectName: string;
  semesterNumber: number;
  studentName?: string;
  studentEmail?: string;
  units: NoteUnit[];
  initialTopicId?: string | null;
  topicsByUnit: Record<string, Topic[]>;
};

export function NotesWorkspaceClient({
  subjectId,
  subjectName,
  semesterNumber,
  studentName,
  studentEmail,
  units,
  initialTopicId,
  topicsByUnit,
}: NotesWorkspaceClientProps) {
  const activeUnit = units[0] ?? null;

  const topicsInActiveUnit = useMemo(() => {
    return activeUnit ? topicsByUnit[activeUnit.id] ?? [] : [];
  }, [activeUnit, topicsByUnit]);

  const [activeTopicId, setActiveTopicId] = useState<string | null>(() => {
    if (
      initialTopicId &&
      topicsInActiveUnit.some((t) => t.id === initialTopicId)
    ) {
      return initialTopicId;
    }
    return topicsInActiveUnit[0]?.id ?? null;
  });

  // Desktop rail open by default; mobile (< 768px) drawer collapsed by default
  const [desktopRailOpen, setDesktopRailOpen] = useState(true);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  // Instant 0ms topic page-jump & scroll-spy coordination for single Unit PDF mode
  const jumpSeqRef = useRef(0);
  const isProgrammaticScrollRef = useRef(false);
  const scrollUnlockTimerRef = useRef<number | null>(null);
  const [jumpRequest, setJumpRequest] = useState<{
    page: number;
    seq: number;
  } | null>(() => {
    if (!activeUnit || !initialTopicId) return null;
    const matched = topicsInActiveUnit.find((t) => t.id === initialTopicId);
    if (matched?.start_page && matched.start_page > 1) {
      return { page: matched.start_page, seq: 1 };
    }
    return null;
  });

  useEffect(() => {
    return () => {
      if (scrollUnlockTimerRef.current !== null) {
        window.clearTimeout(scrollUnlockTimerRef.current);
      }
    };
  }, []);

  // Topics with valid `start_page` sorted ascending for O(n) scroll-spy lookup
  const indexedTopicsByPage = useMemo(() => {
    return topicsInActiveUnit
      .filter(
        (t): t is Topic & { start_page: number } =>
          typeof t.start_page === "number" && t.start_page >= 1
      )
      .sort((a, b) => a.start_page - b.start_page);
  }, [topicsInActiveUnit]);

  const activeTopic = useMemo(() => {
    if (!activeTopicId) return topicsInActiveUnit[0] ?? null;
    return (
      topicsInActiveUnit.find((t) => t.id === activeTopicId) ??
      topicsInActiveUnit[0] ??
      null
    );
  }, [activeTopicId, topicsInActiveUnit]);

  // Persist lightweight resume marker so subject dashboard can resume the active topic
  useEffect(() => {
    if (typeof window === "undefined" || !activeUnit) return;
    try {
      localStorage.setItem(
        `qoncepto_resume_${subjectId}`,
        JSON.stringify({
          subjectId,
          unitNumber: activeUnit.unit_number,
          unitTitle: activeUnit.title,
          topicId: activeTopic?.id,
          topicTitle: activeTopic?.title,
          timestamp: Date.now(),
          completed: false,
        })
      );
    } catch {
      // Ignore storage errors
    }
  }, [subjectId, activeUnit, activeTopic]);

  // Close mobile drawer on Escape
  useEffect(() => {
    if (!mobileDrawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileDrawerOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileDrawerOpen]);

  const handleToggleSidebar = () => {
    if (typeof window !== "undefined" && window.innerWidth < 768) {
      setMobileDrawerOpen((prev) => !prev);
    } else {
      setDesktopRailOpen((prev) => !prev);
    }
  };

  const handleToggleFocusMode = () => {
    if (typeof window !== "undefined" && window.innerWidth < 768) {
      setMobileDrawerOpen(false);
    } else {
      setDesktopRailOpen((prev) => !prev);
    }
  };

  const handleSelectTopic = useCallback(
    (topicId: string) => {
      setActiveTopicId(topicId);
      setMobileDrawerOpen(false);

      if (activeUnit) {
        const selected = topicsInActiveUnit.find((t) => t.id === topicId);
        const targetPage =
          typeof selected?.start_page === "number" && selected.start_page >= 1
            ? selected.start_page
            : 1;
        isProgrammaticScrollRef.current = true;
        if (scrollUnlockTimerRef.current !== null) {
          window.clearTimeout(scrollUnlockTimerRef.current);
        }
        scrollUnlockTimerRef.current = window.setTimeout(() => {
          isProgrammaticScrollRef.current = false;
          scrollUnlockTimerRef.current = null;
        }, 900);
        jumpSeqRef.current = Math.max(jumpSeqRef.current, 1) + 1;
        setJumpRequest({ page: targetPage, seq: jumpSeqRef.current });
      }
    },
    [activeUnit, topicsInActiveUnit]
  );

  // Scroll-spy: as student scrolls a combined Unit PDF, highlight the matching topic in the left rail
  const handleActivePageChange = useCallback(
    (pageNumber: number) => {
      if (!activeUnit || indexedTopicsByPage.length === 0) return;
      if (isProgrammaticScrollRef.current) return;

      let matchedTopicId = indexedTopicsByPage[0].id;
      for (const topic of indexedTopicsByPage) {
        if (topic.start_page <= pageNumber) {
          matchedTopicId = topic.id;
        } else {
          break;
        }
      }
      setActiveTopicId((prev) =>
        prev === matchedTopicId ? prev : matchedTopicId
      );
    },
    [activeUnit, indexedTopicsByPage]
  );

  const unitHasVideos = useMemo(
    () => topicsInActiveUnit.some((t) => Boolean(t.has_video)),
    [topicsInActiveUnit]
  );

  const paddedUnitNumber = activeUnit
    ? String(activeUnit.unit_number).padStart(2, "0")
    : "01";
  const topicCountLabel = `${topicsInActiveUnit.length} ${
    topicsInActiveUnit.length === 1 ? "topic" : "topics"
  }`;

  const renderRailContent = (isMobileDrawer: boolean) => (
    <>
      {/* Top Unit Header */}
      <div className="px-4 pt-4 pb-3.5 border-b border-slate-200/60 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-mono text-[11px] font-semibold tracking-wider uppercase text-brand-600">
              UNIT {paddedUnitNumber}
            </span>
            <span className="px-2 py-0.5 rounded-full bg-slate-200/70 text-slate-600 text-[10px] font-medium truncate">
              Sem {semesterNumber} Exam
            </span>
          </div>

          {isMobileDrawer && (
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(false)}
              aria-label="Close topics drawer"
              className="w-7 h-7 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 flex items-center justify-center transition-colors cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <h1 className="mt-1.5 text-[15px] font-bold text-slate-900 leading-snug tracking-tight">
          {activeUnit?.title || "Chapter Notes"}
        </h1>
        <p className="mt-0.5 text-xs text-slate-500 truncate">
          {subjectName} · {topicCountLabel}
        </p>
      </div>

      {/* Scrollable Topic List */}
      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-1">
        <div className="flex items-center justify-between px-1.5 pb-1.5">
          <span className="text-[10px] font-semibold tracking-wider uppercase text-slate-400">
            CHAPTER TOPICS
          </span>
          <span className="text-[10px] font-mono text-slate-400 tabular-nums">
            {topicsInActiveUnit.length} shown
          </span>
        </div>

        {topicsInActiveUnit.length === 0 ? (
          <p className="px-2 py-6 text-center text-xs text-slate-400">
            No topics added to this unit yet.
          </p>
        ) : (
          topicsInActiveUnit.map((topic) => {
            const isActive = activeTopic?.id === topic.id;
            return (
              <button
                key={topic.id}
                type="button"
                onClick={() => handleSelectTopic(topic.id)}
                className={`w-full text-left px-2.5 py-2 rounded-xl flex items-start gap-2.5 transition-all duration-150 cursor-pointer ${
                  isActive
                    ? "bg-white shadow-[0_1px_3px_rgba(15,23,42,0.06)] border border-slate-200/90 font-semibold text-slate-900"
                    : "border border-transparent text-slate-600 hover:bg-slate-200/50 hover:text-slate-900 font-medium"
                }`}
              >
                <span
                  className={`font-mono text-[11px] leading-none px-1.5 py-1 rounded-md shrink-0 mt-0.5 tabular-nums transition-colors ${
                    isActive
                      ? "bg-brand-600 text-white font-semibold"
                      : "bg-slate-200/75 text-slate-600"
                  }`}
                >
                  {topic.topic_number}
                </span>

                <span className="flex-1 min-w-0 text-[13px] leading-snug line-clamp-2">
                  {topic.title}
                </span>

                <Star
                  aria-hidden="true"
                  className={`h-3.5 w-3.5 shrink-0 mt-0.5 transition-colors ${
                    topic.is_important
                      ? "text-amber-500 fill-amber-400"
                      : "text-slate-300"
                  }`}
                />
              </button>
            );
          })
        )}
      </div>
    </>
  );

  return (
    <div className="h-screen h-[100dvh] w-full overflow-hidden flex flex-col bg-[#F4F5F7] text-slate-900 antialiased">
      {/* A. Minimal Top Header (fade edge, no solid border) */}
      <header className="relative h-13 shrink-0 bg-[#F4F5F7]/90 backdrop-blur-md px-3.5 sm:px-5 flex items-center justify-between gap-2.5 z-20">
        {/* Left: Compact ← Chapters + hairline divider + minimal breadcrumb */}
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <Link
            href={`/app/subjects/${subjectId}/notes`}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-950 transition-colors shrink-0"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Chapters</span>
          </Link>

          <span
            aria-hidden="true"
            className="h-3.5 w-px bg-slate-200/90 shrink-0"
          />

          <nav
            aria-label="Breadcrumb"
            className="flex items-center gap-1.5 text-xs min-w-0"
          >
            <span className="text-slate-500 truncate max-w-[115px] sm:max-w-[240px]">
              {subjectName}
            </span>
            <ChevronRight className="h-3.5 w-3.5 text-slate-300 shrink-0" />
            <span className="font-semibold text-slate-800 shrink-0">
              Unit {paddedUnitNumber}
            </span>
          </nav>
        </div>

        {/* Right: Video Lectures shortcut (when unit has lectures) + PanelLeft toggle */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {activeUnit && unitHasVideos && (
            <Link
              href={
                activeTopic?.has_video
                  ? `/app/subjects/${subjectId}/videos/${activeUnit.unit_number}/${encodeURIComponent(
                      activeTopic.id
                    )}`
                  : `/app/subjects/${subjectId}/videos/${activeUnit.unit_number}`
              }
              aria-label="Open video lectures"
              className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-200/60 hover:text-[#5B4DFF] transition-colors"
            >
              <Video className="h-4 w-4 text-[#5B4DFF]" />
              <span className="hidden sm:inline">Lectures</span>
            </Link>
          )}

          <button
            type="button"
            onClick={handleToggleSidebar}
            aria-label="Toggle chapter topics sidebar"
            title="Toggle chapter topics"
            className="w-8 h-8 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/60 flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <PanelLeft className="h-4 w-4" />
          </button>
        </div>

        {/* Smooth Fade-Out Edge Instead of Solid Border */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-full h-5 bg-gradient-to-b from-[#F4F5F7]/90 via-[#F4F5F7]/40 to-transparent"
        />
      </header>

      {/* Main Two-Pane Body */}
      <div className="flex-1 min-h-0 flex overflow-hidden relative">
        {/* B1. Desktop Left Rail */}
        <aside
          aria-label="Chapter topics"
          className={`hidden md:flex shrink-0 bg-[#F9FAFB] flex-col overflow-hidden transition-[width,opacity] duration-200 ease-out ${
            desktopRailOpen
              ? "w-[268px] border-r border-slate-200/75 opacity-100"
              : "w-0 border-r-0 opacity-0 pointer-events-none"
          }`}
        >
          <div className="w-[268px] h-full flex flex-col">
            {renderRailContent(false)}
          </div>
        </aside>

        {/* B2. Mobile Slide-Over Drawer (< 768px) */}
        {mobileDrawerOpen && (
          <div className="md:hidden fixed inset-0 z-40 flex">
            <div
              onClick={() => setMobileDrawerOpen(false)}
              className="fixed inset-0 bg-slate-900/25 backdrop-blur-[1px]"
              aria-hidden="true"
            />
            <aside
              aria-label="Chapter topics drawer"
              className="relative z-50 w-[276px] max-w-[85vw] h-full bg-[#F9FAFB] border-r border-slate-200/80 shadow-2xl flex flex-col"
            >
              {renderRailContent(true)}
            </aside>
          </div>
        )}

        {/* C & D. Frameless Center PDF Reader + Right Vertical Floating Pill */}
        {activeUnit ? (
          <TopicReaderWorkspace
            studentName={studentName}
            studentEmail={studentEmail}
            unit={activeUnit}
            topic={activeTopic}
            isFocusMode={!desktopRailOpen}
            onToggleFocusMode={handleToggleFocusMode}
            jumpRequest={jumpRequest}
            onActivePageChange={handleActivePageChange}
          />
        ) : (
          <div className="flex-1 flex items-center justify-center bg-[#F4F5F7] text-xs font-medium text-slate-400">
            No units currently available for this subject.
          </div>
        )}
      </div>
    </div>
  );
}
