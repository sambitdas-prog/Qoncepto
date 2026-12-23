"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowLeft,
  ChevronRight,
  PanelLeft,
  Star,
  Video,
  X,
} from "lucide-react";
import { MarkCompletedButton } from "@/components/progress/MarkCompletedButton";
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
  const [isPdfReady, setIsPdfReady] = useState(Boolean(activeUnit?.has_pdf));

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
      <div
        className={`border-b border-slate-200/60 dark:border-white/[0.08] shrink-0 ${
          isMobileDrawer ? "px-3.5 pt-3.5 pb-3" : "px-4 pt-4 pb-3.5"
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
            <span
              className={`font-mono font-semibold tracking-wider uppercase text-brand-600 dark:text-[#A5B4FC] ${
                isMobileDrawer ? "text-[10.5px]" : "text-[11px]"
              }`}
            >
              UNIT {paddedUnitNumber}
            </span>
            <span
              className={`px-2 py-0.5 rounded-full bg-slate-200/70 dark:bg-white/[0.08] text-slate-600 dark:text-slate-300 font-medium truncate ${
                isMobileDrawer ? "text-[9.5px]" : "text-[10px]"
              }`}
            >
              Sem {semesterNumber} Exam
            </span>
          </div>

          {isMobileDrawer && (
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(false)}
              aria-label="Close topics drawer"
              className="w-7 h-7 rounded-full text-slate-400 hover:text-slate-700 dark:hover:text-white active:bg-slate-200/70 dark:active:bg-white/10 flex items-center justify-center transition-colors cursor-pointer shrink-0 touch-manipulation"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <h1
          className={`mt-1.5 font-bold text-slate-900 dark:text-slate-100 leading-snug tracking-tight ${
            isMobileDrawer ? "text-[14px]" : "text-[15px]"
          }`}
        >
          {activeUnit?.title || "Chapter Notes"}
        </h1>
        <p
          className={`mt-0.5 text-slate-500 dark:text-slate-400 truncate ${
            isMobileDrawer ? "text-[11px]" : "text-xs"
          }`}
        >
          {subjectName} · {topicCountLabel}
        </p>
      </div>

      {/* Scrollable Topic List */}
      <div
        className={`flex-1 overflow-y-auto space-y-1 ${
          isMobileDrawer ? "px-2.5 py-2.5" : "px-3 py-3"
        }`}
      >
        <div className="flex items-center justify-between px-2 pb-1">
          <span className="text-[9.5px] sm:text-[10px] font-semibold tracking-wider uppercase text-slate-400 dark:text-slate-500">
            CHAPTER TOPICS
          </span>
          <span className="text-[9.5px] sm:text-[10px] font-mono text-slate-400 dark:text-slate-500 tabular-nums">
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
                className={`w-full text-left rounded-xl flex items-center gap-2.5 transition-all duration-150 cursor-pointer touch-manipulation ${
                  isMobileDrawer ? "px-2 py-2" : "px-2.5 py-2"
                } ${
                  isActive
                    ? "bg-white dark:bg-[#161C26] shadow-[0_1px_3px_rgba(15,23,42,0.06)] border border-slate-200/90 dark:border-white/12 font-semibold text-slate-900 dark:text-slate-100"
                    : "border border-transparent text-slate-600 dark:text-slate-300 hover:bg-slate-200/50 dark:hover:bg-white/[0.06] hover:text-slate-900 dark:hover:text-white font-medium"
                }`}
              >
                <span
                  className={`font-mono leading-none rounded-md shrink-0 text-center tabular-nums transition-colors ${
                    isMobileDrawer
                      ? "text-[10.5px] px-1.5 py-1 min-w-[30px]"
                      : "text-[11px] px-1.5 py-1 min-w-[32px]"
                  } ${
                    isActive
                      ? "bg-brand-600 text-white font-semibold"
                      : "bg-slate-200/75 dark:bg-white/10 text-slate-600 dark:text-slate-300"
                  }`}
                >
                  {topic.topic_number}
                </span>

                <span
                  className={`flex-1 min-w-0 leading-snug line-clamp-2 ${
                    isMobileDrawer ? "text-[12.5px]" : "text-[13px]"
                  }`}
                >
                  {topic.title}
                </span>

                <Star
                  aria-hidden="true"
                  className={`shrink-0 transition-colors ${
                    isMobileDrawer ? "h-3.5 w-3.5" : "h-3.5 w-3.5"
                  } ${
                    topic.is_important
                      ? "text-amber-500 fill-amber-400"
                      : "text-slate-300 dark:text-slate-600"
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
    <div className="h-screen h-[100dvh] w-full overflow-hidden flex flex-col bg-[#F4F5F7] dark:bg-[#0C1014] text-slate-900 dark:text-slate-100 antialiased">
      {/* A. Minimal Top Header (fade edge, no solid border) */}
      <header className="relative h-13 shrink-0 bg-[#F4F5F7]/90 dark:bg-[#0C1014]/92 backdrop-blur-md px-3 sm:px-5 flex items-center justify-between gap-3 z-20">
        {/* Left: Compact ← Chapters + hairline divider + minimal breadcrumb */}
        <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1">
          <Link
            href={`/app/subjects/${subjectId}/notes`}
            className="inline-flex items-center gap-1.5 h-8 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white transition-colors shrink-0"
          >
            <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
            <span>Chapters</span>
          </Link>

          <span
            aria-hidden="true"
            className="h-3.5 w-px bg-slate-200/90 dark:bg-white/12 shrink-0"
          />

          <nav
            aria-label="Breadcrumb"
            className="flex items-center gap-1.5 text-xs min-w-0"
          >
            <span className="hidden sm:inline text-slate-500 dark:text-slate-400 truncate max-w-[200px] md:max-w-[260px]">
              {subjectName}
            </span>
            <ChevronRight className="hidden sm:block h-3.5 w-3.5 text-slate-300 dark:text-slate-600 shrink-0" />
            <span className="font-semibold text-slate-800 dark:text-slate-100 whitespace-nowrap shrink-0">
              Unit {paddedUnitNumber}
            </span>
          </nav>
        </div>

        {/* Right: Mark as Completed + Video Lectures shortcut + PanelLeft toggle */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {activeUnit && (
            <MarkCompletedButton
              subjectId={subjectId}
              resourceType="notes"
              resourceId={activeUnit.id}
              hasPublishedContent={Boolean(activeUnit.has_pdf || isPdfReady)}
              compact
            />
          )}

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
              title="Open video lectures"
              className="h-8 w-8 sm:w-auto sm:px-2.5 rounded-lg inline-flex items-center justify-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-white/10 hover:text-[#5B4DFF] dark:hover:text-[#A5B4FC] transition-colors shrink-0"
            >
              <Video className="h-4 w-4 text-[#5B4DFF] dark:text-[#A5B4FC] shrink-0" />
              <span className="hidden sm:inline">Lectures</span>
            </Link>
          )}

          <button
            type="button"
            onClick={handleToggleSidebar}
            aria-label="Toggle chapter topics sidebar"
            title="Toggle chapter topics"
            className="h-8 w-8 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-white/10 flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <PanelLeft className="h-4 w-4" />
          </button>
        </div>

        {/* Smooth Fade-Out Edge Instead of Solid Border */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-full h-5 bg-gradient-to-b from-[#F4F5F7]/90 via-[#F4F5F7]/40 dark:from-[#0C1014]/90 dark:via-[#0C1014]/40 to-transparent"
        />
      </header>

      {/* Main Two-Pane Body */}
      <div className="flex-1 min-h-0 flex overflow-hidden relative">
        {/* B1. Desktop Left Rail */}
        <aside
          aria-label="Chapter topics"
          className={`hidden md:flex shrink-0 bg-[#F9FAFB] dark:bg-[#11151C] flex-col overflow-hidden transition-[width,opacity] duration-200 ease-out ${
            desktopRailOpen
              ? "w-[268px] border-r border-slate-200/75 dark:border-white/[0.08] opacity-100"
              : "w-0 border-r-0 opacity-0 pointer-events-none"
          }`}
        >
          <div className="w-[268px] h-full flex flex-col">
            {renderRailContent(false)}
          </div>
        </aside>

        {/* B2. Mobile Slide-Over Drawer (< 768px) with Smooth Slide-In / Slide-Out & Swipe Close */}
        <AnimatePresence>
          {mobileDrawerOpen && (
            <motion.div
              key="mobile-topics-layer"
              initial={{ opacity: 1 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 1 }}
              className="md:hidden fixed inset-0 z-40 flex"
            >
              <motion.div
                key="mobile-topics-backdrop"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2, ease: "easeOut" }}
                onClick={() => setMobileDrawerOpen(false)}
                className="fixed inset-0 bg-slate-900/30 dark:bg-black/60 backdrop-blur-[2px]"
                aria-hidden="true"
              />
              <motion.aside
                key="mobile-topics-drawer"
                aria-label="Chapter topics drawer"
                initial={{ x: "-100%" }}
                animate={{ x: 0 }}
                exit={{ x: "-100%" }}
                transition={{
                  type: "spring",
                  stiffness: 360,
                  damping: 34,
                  mass: 0.85,
                }}
                drag="x"
                dragConstraints={{ left: -280, right: 0 }}
                dragElastic={{ left: 0.1, right: 0 }}
                onDragEnd={(_event, info) => {
                  if (info.offset.x < -65 || info.velocity.x < -380) {
                    setMobileDrawerOpen(false);
                  }
                }}
                className="relative z-50 w-[min(264px,78vw)] h-full rounded-r-[22px] bg-[#F9FAFB] dark:bg-[#11151C] border-r border-slate-200/80 dark:border-white/10 shadow-2xl pb-[env(safe-area-inset-bottom)] flex flex-col overflow-hidden"
              >
                {renderRailContent(true)}
              </motion.aside>
            </motion.div>
          )}
        </AnimatePresence>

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
            onPdfLoaded={setIsPdfReady}
          />
        ) : (
          <div className="flex-1 flex items-center justify-center bg-[#F4F5F7] dark:bg-[#0C1014] text-xs font-medium text-slate-400">
            No units currently available for this subject.
          </div>
        )}
      </div>
    </div>
  );
}
