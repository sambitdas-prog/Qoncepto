"use client";

import {
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowLeft,
  Bell,
  BellOff,
  BookOpen,
  ClipboardCheck,
  Compass,
  FileText,
  FolderKanban,
  History,
  LogOut,
  PanelRightClose,
  PanelRightOpen,
  Pencil,
  PlayCircle,
  Presentation,
  Radio,
  Settings,
  UserCircle2,
  type LucideIcon,
} from "lucide-react";
import { Logo } from "@/components/brand/Logo";
import { useOptionalStudentProfile } from "@/components/profile/StudentProfileContext";
import { ThemeToggleButton } from "@/components/theme/ThemeToggleButton";
import { getStudentAvatarColorClass } from "@/lib/profile/avatar-color";
import { formatDisplayPhoneNumber } from "@/lib/validation/auth";
import { performStudentSignOut } from "@/lib/auth/client-signout";
import {
  formatRelativeTime,
  useBatchUpdatesBroadcaster,
  type SubjectUpdateItem,
  type SubjectUpdateType,
} from "@/lib/academic/feed-store";
import { useOverallProgress } from "@/lib/academic/progress-store";
import type { CurriculumSubject } from "@/lib/academic/student-context";
import { useAppPreferences } from "@/lib/settings/preferences";

export type WorkspaceNavTab =
  | "courses"
  | "notes"
  | "videos"
  | "pyqs"
  | "ppts"
  | "short-notes"
  | "tests"
  | "explore"
  | "settings";

export interface StudentWorkspaceFrameProps {
  studentName: string;
  firstName: string;
  studentEmail: string;
  avatarUrl: string | null;
  universityName: string;
  collegeName: string;
  departmentCode: string;
  semesterNumber: number;
  subjects: CurriculumSubject[];
  hasPurchasedBatch: boolean;
  purchasedSubjectIds: string[];
  initialUpdates: SubjectUpdateItem[];
  children: ReactNode;
}

const PRIMARY_NAV_ITEMS: ReadonlyArray<{
  id: Exclude<WorkspaceNavTab, "explore" | "settings">;
  label: string;
  shortLabel: string;
  href: string;
  icon: LucideIcon;
  accentColor: string;
}> = [
  {
    id: "courses",
    label: "My Courses",
    shortLabel: "Courses",
    href: "/app/dashboard?tab=courses",
    icon: FolderKanban,
    accentColor: "text-amber-600",
  },
  {
    id: "notes",
    label: "Semester Notes",
    shortLabel: "Notes",
    href: "/app/dashboard?tab=notes",
    icon: BookOpen,
    accentColor: "text-emerald-600",
  },
  {
    id: "videos",
    label: "Video Lectures",
    shortLabel: "Videos",
    href: "/app/dashboard?tab=videos",
    icon: PlayCircle,
    accentColor: "text-[#5B4DFF]",
  },
  {
    id: "pyqs",
    label: "PYQs",
    shortLabel: "PYQs",
    href: "/app/dashboard?tab=pyqs",
    icon: History,
    accentColor: "text-orange-600",
  },
  {
    id: "ppts",
    label: "Teacher PPTs",
    shortLabel: "PPTs",
    href: "/app/dashboard?tab=ppts",
    icon: Presentation,
    accentColor: "text-sky-600",
  },
  {
    id: "short-notes",
    label: "Short Notes",
    shortLabel: "Short Notes",
    href: "/app/dashboard?tab=short-notes",
    icon: FileText,
    accentColor: "text-rose-600",
  },
  {
    id: "tests",
    label: "Mock Tests",
    shortLabel: "Tests",
    href: "/app/dashboard?tab=tests",
    icon: ClipboardCheck,
    accentColor: "text-teal-600",
  },
];

const UPDATE_STYLE: Record<
  SubjectUpdateType,
  { label: string; cardCls: string; labelCls: string }
> = {
  notes: {
    label: "Notes",
    cardCls:
      "border-l-[#10B981] bg-gradient-to-r from-[#ECFDF5] to-[#D1FAE5]/55 dark:from-emerald-500/15 dark:to-emerald-500/5",
    labelCls: "text-emerald-800 dark:text-emerald-300",
  },
  video: {
    label: "Lecture",
    cardCls:
      "border-l-[#F59E0B] bg-gradient-to-r from-[#FFFBEB] to-[#FEF3C7]/65 dark:from-amber-500/15 dark:to-amber-500/5",
    labelCls: "text-amber-800 dark:text-amber-300",
  },
  ppt: {
    label: "PPT",
    cardCls:
      "border-l-[#0284C7] bg-gradient-to-r from-sky-50 to-sky-100/60 dark:from-sky-500/15 dark:to-sky-500/5",
    labelCls: "text-sky-800 dark:text-sky-300",
  },
  short_notes: {
    label: "Short Notes",
    cardCls:
      "border-l-[#F43F5E] bg-gradient-to-r from-rose-50 to-rose-100/55 dark:from-rose-500/15 dark:to-rose-500/5",
    labelCls: "text-rose-800 dark:text-rose-300",
  },
  announcement: {
    label: "Batch",
    cardCls:
      "border-l-[#5B4DFF] bg-gradient-to-r from-[#EEF2FF] to-[#E0E7FF]/60 dark:from-[#5B4DFF]/20 dark:to-[#5B4DFF]/5",
    labelCls: "text-[#5B4DFF] dark:text-[#A5B4FC]",
  },
};

const SPRING_SNAPPY = { type: "spring" as const, stiffness: 360, damping: 28 };

// Routes that stay full-screen and completely outside the dashboard shell:
// 1. Notes PDF Reader: /app/subjects/<id>/notes/<unitNumber>
// 2. Chapter Video Playlist: /app/subjects/<id>/videos/<unitNumber>
// 3. Video Watch Player: /app/subjects/<id>/videos/<unitNumber>/<topicId>
const NOTES_READER_RE = /^\/app\/subjects\/[^/]+\/notes\/[^/]+$/;
const SHORT_NOTES_READER_RE = /^\/app\/subjects\/[^/]+\/short-notes\/[^/]+$/;
const PPT_READER_RE = /^\/app\/subjects\/[^/]+\/ppts\/[^/]+\/[^/]+$/;
const PYQ_READER_RE = /^\/app\/subjects\/[^/]+\/pyqs\/[^/]+$/;
const VIDEO_PLAYLIST_RE = /^\/app\/subjects\/[^/]+\/videos\/[^/]+$/;
const VIDEO_PLAYER_RE = /^\/app\/subjects\/[^/]+\/videos\/[^/]+\/[^/]+$/;

function formatInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "ST";
  return parts
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

function resolveActiveTab(
  pathname: string,
  tabParam: string | null,
  hasPurchasedCourses: boolean
): WorkspaceNavTab {
  if (/^\/app\/subjects\/[^/]+\/notes/.test(pathname)) return "notes";
  if (/^\/app\/subjects\/[^/]+\/short-notes/.test(pathname)) return "short-notes";
  if (/^\/app\/subjects\/[^/]+\/ppts/.test(pathname)) return "ppts";
  if (/^\/app\/subjects\/[^/]+\/pyqs/.test(pathname)) return "pyqs";
  if (/^\/app\/subjects\/[^/]+\/videos/.test(pathname)) return "videos";
  if (/^\/app\/subjects\/[^/]+$/.test(pathname)) return "courses";

  if (
    tabParam === "courses" ||
    tabParam === "notes" ||
    tabParam === "videos" ||
    tabParam === "pyqs" ||
    tabParam === "ppts" ||
    tabParam === "short-notes" ||
    tabParam === "tests" ||
    tabParam === "explore" ||
    tabParam === "settings"
  ) {
    return tabParam;
  }
  return hasPurchasedCourses ? "courses" : "explore";
}

function resolveSubpageNav(
  pathname: string,
  subjects: CurriculumSubject[]
): { backHref: string; backLabel: string } | null {
  const pptsUnitMatch = pathname.match(/^\/app\/subjects\/([^/]+)\/ppts\/[^/]+$/);
  if (pptsUnitMatch) {
    const [, subjectId] = pptsUnitMatch;
    return {
      backHref: `/app/subjects/${subjectId}/ppts`,
      backLabel: "Teacher PPTs",
    };
  }

  const subjectSectionMatch = pathname.match(
    /^\/app\/subjects\/([^/]+)\/(videos|notes|short-notes|ppts|pyqs)$/
  );
  if (subjectSectionMatch) {
    const [, subjectId, section] = subjectSectionMatch;
    const subj = subjects.find((s) => s.id === subjectId);
    if (!subj && section === "notes") {
      return {
        backHref: "/app/dashboard?tab=notes",
        backLabel: "Semester Notes",
      };
    }
    if (!subj && section === "pyqs") {
      return {
        backHref: "/app/dashboard?tab=pyqs",
        backLabel: "PYQs",
      };
    }
    return {
      backHref: `/app/subjects/${subjectId}`,
      backLabel: subj ? subj.name : "Subject",
    };
  }

  const subjectMatch = pathname.match(/^\/app\/subjects\/([^/]+)$/);
  if (subjectMatch) {
    return {
      backHref: "/app/dashboard",
      backLabel: "My Courses",
    };
  }

  return null;
}

function StudentWorkspaceFrameInner({
  studentName,
  firstName,
  studentEmail,
  avatarUrl,
  universityName,
  collegeName,
  departmentCode,
  semesterNumber,
  subjects,
  hasPurchasedBatch,
  purchasedSubjectIds,
  initialUpdates,
  children,
}: StudentWorkspaceFrameProps) {
  const pathname = usePathname() || "/app/dashboard";
  const searchParams = useSearchParams();
  const profile = useOptionalStudentProfile();

  const [bellOpen, setBellOpen] = useState(false);
  const [avatarMenuOpen, setAvatarMenuOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [rightRailOpen, setRightRailOpen] = useState(false);
  const greetingScrollRef = useRef<HTMLDivElement>(null);

  // Auto-dismiss mobile/desktop floating overlays whenever the route changes
  useEffect(() => {
    queueMicrotask(() => {
      setBellOpen(false);
      setAvatarMenuOpen(false);
    });
  }, [pathname]);

  const isStandaloneReaderOrPlayer =
    NOTES_READER_RE.test(pathname) ||
    SHORT_NOTES_READER_RE.test(pathname) ||
    PPT_READER_RE.test(pathname) ||
    PYQ_READER_RE.test(pathname) ||
    VIDEO_PLAYLIST_RE.test(pathname) ||
    VIDEO_PLAYER_RE.test(pathname);

  const hasPurchasedCourses = subjects.length > 0 || hasPurchasedBatch;
  const activeTab = resolveActiveTab(
    pathname,
    searchParams.get("tab"),
    hasPurchasedCourses
  );

  // Reset sticky-collapse scroll container to top when switching between My Courses & Explore
  useEffect(() => {
    greetingScrollRef.current?.scrollTo({ top: 0 });
  }, [activeTab]);
  const subpageNav = useMemo(
    () => resolveSubpageNav(pathname, subjects),
    [pathname, subjects]
  );

  const liveName = profile?.studentName || studentName;
  const liveFirstName =
    profile?.studentName?.trim().split(/\s+/)[0] || firstName || "Student";
  const liveAvatarUrl = profile !== null ? profile.avatarUrl : avatarUrl;
  const liveEmail = profile?.student.email || studentEmail;
  const livePhone = formatDisplayPhoneNumber(profile?.student.phone);
  const initials = formatInitials(liveName);
  const avatarColorClass = getStudentAvatarColorClass(
    profile?.student.id || liveEmail || liveName
  );
  const paddedSem = String(semesterNumber).padStart(2, "0");

  const overallProgress = useOverallProgress(
    useMemo(
      () => subjects.map((s) => ({ id: s.id, noteUnitsCount: s.noteUnitsCount })),
      [subjects]
    )
  );

  const { prefs: appPrefs } = useAppPreferences();
  const broadcastsPrefs = appPrefs.broadcasts;
  const broadcastsEnabled = broadcastsPrefs.enabled;

  const rawRealtimeUpdates = useBatchUpdatesBroadcaster({
    hasPurchasedBatch:
      !isStandaloneReaderOrPlayer && hasPurchasedBatch && broadcastsEnabled,
    semesterNumber,
    purchasedSubjectIds,
    subjects,
    initialUpdates,
  });

  const realtimeUpdates = useMemo(() => {
    if (!broadcastsEnabled) return [];
    return rawRealtimeUpdates.filter((item) => {
      if (item.type === "notes") return broadcastsPrefs.notes;
      if (item.type === "video") return broadcastsPrefs.video;
      if (item.type === "ppt" || item.type === "short_notes") {
        return broadcastsPrefs.pyqsPpts;
      }
      return true;
    });
  }, [
    broadcastsEnabled,
    broadcastsPrefs.notes,
    broadcastsPrefs.video,
    broadcastsPrefs.pyqsPpts,
    rawRealtimeUpdates,
  ]);

  // Preserve PDF notes reader and video player pages completely unchanged
  if (isStandaloneReaderOrPlayer) {
    return <>{children}</>;
  }

  const handleOpenProfile = () => {
    setAvatarMenuOpen(false);
    setBellOpen(false);
    profile?.openProfile("main");
  };

  const handleMobileSignOut = async () => {
    try {
      setSigningOut(true);
      setAvatarMenuOpen(false);
      await performStudentSignOut();
    } finally {
      setSigningOut(false);
    }
  };

  const isSettingsView = activeTab === "settings";
  const showGreetingHeader =
    pathname === "/app/dashboard" &&
    !subpageNav &&
    (activeTab === "courses" || activeTab === "explore");
  const isFixedHeaderView =
    pathname === "/app/dashboard" &&
    (activeTab === "notes" ||
      activeTab === "pyqs" ||
      activeTab === "videos" ||
      activeTab === "ppts" ||
      activeTab === "short-notes");
  const hasTopBackHeader = Boolean(subpageNav || isSettingsView);

  // Switch `/app/dashboard` query tabs purely on the client (< 1 ms, zero server round-trips)
  // when already on `/app/dashboard`; let Next.js `<Link>` handle cross-route navigation normally.
  const handleDashboardLinkClick = (
    href: string,
    e: ReactMouseEvent<HTMLAnchorElement>
  ) => {
    if (
      pathname !== "/app/dashboard" ||
      window.location.pathname !== "/app/dashboard" ||
      e.metaKey ||
      e.ctrlKey ||
      e.shiftKey ||
      e.altKey ||
      e.button !== 0
    ) {
      return;
    }
    e.preventDefault();
    if (`${window.location.pathname}${window.location.search}` !== href) {
      window.history.pushState(null, "", href);
    }
  };

  return (
    <div className="h-[100dvh] w-full overflow-hidden bg-white dark:bg-[#0C1014] text-[#171B2A] dark:text-slate-100 flex flex-col lg:flex-row antialiased">
      {/* ================================================================ */}
      {/* MOBILE / TABLET (< lg): Embedded Minimal Top Bar                 */}
      {/* ================================================================ */}
      <div className="lg:hidden relative z-30 px-3.5 pt-3 pb-2 flex items-center justify-between gap-3 bg-white dark:bg-[#0C1014] shrink-0">
        <Link
          href="/app/dashboard"
          onClick={(e) => handleDashboardLinkClick("/app/dashboard", e)}
          className="shrink-0"
        >
          <Logo size="md" />
        </Link>

        <div className="flex items-center gap-2 shrink-0">
          <ThemeToggleButton
            size="sm"
            onBeforeToggle={() => {
              setBellOpen(false);
              setAvatarMenuOpen(false);
            }}
          />

          <button
            type="button"
            onClick={() => {
              setAvatarMenuOpen(false);
              setBellOpen((v) => !v);
            }}
            aria-label="Toggle latest updates"
            aria-expanded={bellOpen}
            className={`relative h-9 w-9 rounded-[12px] border flex items-center justify-center transition-colors cursor-pointer ${
              bellOpen
                ? "bg-[#FFFBEB] dark:bg-amber-500/15 border-amber-300/80 dark:border-amber-400/40 text-amber-700 dark:text-amber-300"
                : "bg-[#F8FAFC] dark:bg-[#161C26] border-[#E2E8F0] dark:border-white/10 text-[#171B2A] dark:text-slate-200"
            }`}
          >
            <Bell className="h-4 w-4" />
            {realtimeUpdates.length > 0 && (
              <span className="absolute -top-1 -right-1 h-4 min-w-4 px-1 rounded-full bg-rose-500 text-white font-mono text-[9px] font-bold flex items-center justify-center">
                {realtimeUpdates.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setBellOpen(false);
              setAvatarMenuOpen((v) => !v);
            }}
            aria-label="Open account menu"
            aria-expanded={avatarMenuOpen}
            aria-haspopup="menu"
            className={`h-9 w-9 rounded-full ring-2 overflow-hidden ${avatarColorClass} text-xs font-extrabold flex items-center justify-center transition-all cursor-pointer ${
              avatarMenuOpen
                ? "ring-amber-400 scale-[1.03]"
                : "ring-slate-200/80 dark:ring-white/15"
            }`}
          >
            {liveAvatarUrl ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={liveAvatarUrl}
                alt={liveName}
                className="h-full w-full object-cover"
              />
            ) : (
              initials
            )}
          </button>
        </div>
      </div>

      {/* MOBILE FLOATING FROSTED-GLASS LATEST UPDATES POPUP */}
      <AnimatePresence>
        {bellOpen && (
          <motion.div
            key="mobile-updates-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => setBellOpen(false)}
            className="lg:hidden fixed inset-0 z-50 bg-slate-950/15 backdrop-blur-[2px]"
          >
            <motion.div
              key="mobile-updates-card"
              role="dialog"
              aria-label="Latest updates"
              initial={{ opacity: 0, scale: 0.92, y: -12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: -10 }}
              transition={{
                type: "spring",
                stiffness: 420,
                damping: 30,
                mass: 0.78,
              }}
              onClick={(e) => e.stopPropagation()}
              className="qoncepto-liquid-glass relative mx-3 mt-[60px] max-w-md sm:mx-auto rounded-[24px] p-4 text-[#171B2A] dark:text-slate-100 origin-top-right overflow-hidden"
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-white dark:via-white/25 to-transparent"
              />

              <div className="flex items-center justify-between gap-2 pb-2.5 mb-3 border-b border-slate-900/[0.08] dark:border-white/[0.08]">
                <div className="flex items-center gap-2">
                  <span className="text-[13.5px] font-extrabold tracking-[-0.015em] text-[#171B2A] dark:text-slate-100">
                    Latest Updates
                  </span>
                  {!broadcastsEnabled ? (
                    <span className="font-mono text-[10px] font-medium text-slate-500 dark:text-slate-400">
                      Off
                    </span>
                  ) : hasPurchasedBatch ? (
                    <span className="inline-flex items-center gap-1 font-mono text-[10px] font-medium text-emerald-700 dark:text-emerald-400">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                      <span>
                        {realtimeUpdates.length > 0
                          ? `${realtimeUpdates.length} Live`
                          : "Live"}
                      </span>
                    </span>
                  ) : (
                    <span className="font-mono text-[10px] font-medium text-slate-500 dark:text-slate-400">
                      Free Access
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setBellOpen(false)}
                  className="text-[11.5px] font-semibold text-amber-700 dark:text-amber-400 cursor-pointer"
                >
                  Close
                </button>
              </div>

              {!broadcastsEnabled ? (
                <div className="rounded-[16px] border border-dashed border-slate-900/12 dark:border-white/15 bg-white/55 dark:bg-white/[0.04] px-4 py-5 text-center">
                  <div className="mx-auto flex h-9 w-9 items-center justify-center rounded-full bg-white/85 dark:bg-white/10 border border-slate-200/80 dark:border-white/10 text-slate-400">
                    <BellOff className="h-4 w-4" />
                  </div>
                  <p className="mt-2.5 text-xs font-bold text-[#171B2A] dark:text-slate-100">
                    Updates disabled
                  </p>
                  <p className="mt-1 text-[11px] leading-relaxed text-[#64748B] dark:text-slate-400">
                    Turn on Live Batch Broadcasts in Settings to resume alerts.
                  </p>
                </div>
              ) : !hasPurchasedBatch ? (
                <div className="rounded-[16px] border border-dashed border-slate-900/12 dark:border-white/15 bg-white/55 dark:bg-white/[0.04] px-4 py-5 text-center">
                  <div className="mx-auto flex h-9 w-9 items-center justify-center rounded-full bg-white/85 dark:bg-white/10 border border-slate-200/80 dark:border-white/10 text-slate-400">
                    <BellOff className="h-4 w-4" />
                  </div>
                  <p className="mt-2.5 text-xs font-bold text-[#171B2A] dark:text-slate-100">
                    No batch updates
                  </p>
                  <p className="mt-1 text-[11px] leading-relaxed text-[#64748B] dark:text-slate-400">
                    Live alerts for newly uploaded chapter notes and video
                    lectures appear here when you enroll in a semester batch.
                  </p>
                </div>
              ) : realtimeUpdates.length > 0 ? (
                <div className="space-y-2 max-h-64 overflow-y-auto">
                  {realtimeUpdates.slice(0, 6).map((item) => {
                    const style = UPDATE_STYLE[item.type] ?? UPDATE_STYLE.notes;
                    return (
                      <Link
                        key={item.id}
                        href={item.href}
                        onClick={() => setBellOpen(false)}
                        className={`block rounded-[14px] p-3 border-l-4 ${style.cardCls}`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`font-mono text-[9.5px] font-bold uppercase tracking-wider ${style.labelCls}`}
                          >
                            {item.subjectCode} · {style.label}
                          </span>
                          <span className="font-mono text-[10px] font-medium text-[#64748B] dark:text-slate-400 tabular-nums shrink-0">
                            {formatRelativeTime(item.createdAt)}
                          </span>
                        </div>
                        <p className="mt-1 text-xs font-semibold leading-snug text-[#171B2A] dark:text-slate-100 line-clamp-2">
                          {item.title}
                        </p>
                      </Link>
                    );
                  })}
                </div>
              ) : (
                <div className="rounded-[16px] border border-slate-900/10 dark:border-white/10 bg-white/55 dark:bg-white/[0.04] px-4 py-5 text-center">
                  <div className="mx-auto flex h-9 w-9 items-center justify-center rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                    <Radio className="h-4 w-4" />
                  </div>
                  <p className="mt-2.5 text-xs font-bold text-[#171B2A] dark:text-slate-100">
                    Listening for batch updates
                  </p>
                  <p className="mt-1 text-[11px] leading-relaxed text-[#64748B] dark:text-slate-400">
                    Whenever new notes or video lectures are uploaded for your
                    Semester {semesterNumber} batch, they will appear here live.
                  </p>
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* MOBILE FLOATING FROSTED-GLASS AVATAR ACCOUNT MENU */}
      <AnimatePresence>
        {avatarMenuOpen && (
          <motion.div
            key="mobile-avatar-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14 }}
            onClick={() => setAvatarMenuOpen(false)}
            className="lg:hidden fixed inset-0 z-50 bg-slate-950/10 backdrop-blur-[1.5px]"
          >
            <motion.div
              key="mobile-avatar-menu"
              role="menu"
              aria-label="Account options"
              initial={{ opacity: 0, scale: 0.9, y: -10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.92, y: -8 }}
              transition={{
                type: "spring",
                stiffness: 440,
                damping: 30,
                mass: 0.72,
              }}
              onClick={(e) => e.stopPropagation()}
              className="qoncepto-liquid-glass fixed right-3 top-[60px] w-52 overflow-hidden rounded-[20px] p-1.5 text-[#171B2A] dark:text-slate-100 origin-top-right"
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-5 top-0 h-px bg-gradient-to-r from-transparent via-white dark:via-white/25 to-transparent"
              />

              <div className="space-y-0.5">
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleOpenProfile}
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-[14px] text-[13px] font-semibold text-[#171B2A] dark:text-slate-100 active:bg-white/70 dark:active:bg-white/10 transition-colors cursor-pointer touch-manipulation"
                >
                  <UserCircle2 className="h-4 w-4 text-slate-600 dark:text-slate-300 shrink-0" />
                  <span>User Profile</span>
                </button>

                <Link
                  href="/app/dashboard?tab=settings"
                  role="menuitem"
                  onClick={(e) => {
                    setAvatarMenuOpen(false);
                    handleDashboardLinkClick("/app/dashboard?tab=settings", e);
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-[14px] text-[13px] font-semibold text-[#171B2A] dark:text-slate-100 active:bg-white/70 dark:active:bg-white/10 transition-colors touch-manipulation"
                >
                  <Settings className="h-4 w-4 text-slate-600 dark:text-slate-300 shrink-0" />
                  <span>Settings</span>
                </Link>
              </div>

              <div
                aria-hidden="true"
                className="my-1.5 mx-2 h-px bg-slate-900/[0.08] dark:bg-white/10"
              />

              <button
                type="button"
                role="menuitem"
                disabled={signingOut}
                onClick={() => void handleMobileSignOut()}
                className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-[14px] text-[13px] font-semibold text-rose-600 dark:text-rose-400 active:bg-rose-50/80 dark:active:bg-rose-500/15 transition-colors cursor-pointer touch-manipulation disabled:opacity-50"
              >
                <LogOut className="h-4 w-4 shrink-0" />
                <span>{signingOut ? "Signing out..." : "Sign Out"}</span>
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ================================================================ */}
      {/* COLUMN 1 (Desktop): Persistent Left Sidebar on White Background  */}
      {/* ================================================================ */}
      <aside className="hidden lg:flex lg:w-[248px] shrink-0 flex-col justify-between bg-white dark:bg-[#0C1014] px-6 py-7 select-none">
        <div>
          <Link
            href="/app/dashboard"
            onClick={(e) => handleDashboardLinkClick("/app/dashboard", e)}
            className="inline-flex items-center px-1 rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/50"
          >
            <Logo size="lg" />
          </Link>

          {/* Primary Navigation */}
          <nav
            aria-label="Workspace navigation"
            className="mt-8 flex flex-col gap-1"
          >
            {PRIMARY_NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <Link
                  key={item.id}
                  href={item.href}
                  onClick={(e) => handleDashboardLinkClick(item.href, e)}
                  className={`relative w-full flex items-center gap-3 px-3.5 py-2.5 rounded-[12px] text-[13.5px] transition-colors ${
                    isActive
                      ? "text-[#171B2A] dark:text-slate-100 font-bold"
                      : "text-[#64748B] dark:text-slate-400 hover:text-[#171B2A] dark:hover:text-slate-100 hover:bg-[#F8FAFC] dark:hover:bg-[#161C26] font-semibold"
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="dash-sidebar-active"
                      transition={SPRING_SNAPPY}
                      className="absolute inset-0 rounded-[12px] bg-[#FFFBEB] dark:bg-amber-500/12 border border-amber-200/70 dark:border-amber-400/30"
                    >
                      <span className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-[#F59E0B]" />
                    </motion.span>
                  )}
                  <Icon
                    className={`relative z-10 h-[18px] w-[18px] shrink-0 ${
                      isActive ? item.accentColor : "text-slate-400 dark:text-slate-500"
                    }`}
                  />
                  <span className="relative z-10">{item.label}</span>
                </Link>
              );
            })}
          </nav>

          {/* Subtle Light Partition */}
          <div aria-hidden="true" className="my-3.5 mx-2 h-px bg-slate-200/75 dark:bg-white/[0.08]" />

          {/* Secondary Actions: Explore Courses + Settings */}
          <div className="flex flex-col gap-1">
            <Link
              href="/app/dashboard?tab=explore"
              onClick={(e) =>
                handleDashboardLinkClick("/app/dashboard?tab=explore", e)
              }
              className={`relative w-full flex items-center gap-3 px-3.5 py-2.5 rounded-[12px] text-[13.5px] transition-colors ${
                activeTab === "explore"
                  ? "text-[#171B2A] dark:text-slate-100 font-bold"
                  : "text-[#64748B] dark:text-slate-400 hover:text-[#171B2A] dark:hover:text-slate-100 hover:bg-[#F8FAFC] dark:hover:bg-[#161C26] font-semibold"
              }`}
            >
              {activeTab === "explore" && (
                <motion.span
                  layoutId="dash-sidebar-active"
                  transition={SPRING_SNAPPY}
                  className="absolute inset-0 rounded-[12px] bg-[#FFFBEB] dark:bg-amber-500/12 border border-amber-200/70 dark:border-amber-400/30"
                >
                  <span className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-[#F59E0B]" />
                </motion.span>
              )}
              <Compass
                className={`relative z-10 h-[18px] w-[18px] shrink-0 ${
                  activeTab === "explore"
                    ? "text-[#5B4DFF] dark:text-[#A5B4FC]"
                    : "text-slate-400 dark:text-slate-500"
                }`}
              />
              <span className="relative z-10">Explore Courses</span>
            </Link>

            <Link
              href="/app/dashboard?tab=settings"
              onClick={(e) =>
                handleDashboardLinkClick("/app/dashboard?tab=settings", e)
              }
              className={`relative w-full flex items-center gap-3 px-3.5 py-2.5 rounded-[12px] text-[13.5px] transition-colors ${
                isSettingsView
                  ? "text-[#171B2A] dark:text-slate-100 font-bold"
                  : "text-[#64748B] dark:text-slate-400 hover:text-[#171B2A] dark:hover:text-slate-100 hover:bg-[#F8FAFC] dark:hover:bg-[#161C26] font-semibold"
              }`}
            >
              {isSettingsView && (
                <motion.span
                  layoutId="dash-sidebar-active"
                  transition={SPRING_SNAPPY}
                  className="absolute inset-0 rounded-[12px] bg-[#FFFBEB] dark:bg-amber-500/12 border border-amber-200/70 dark:border-amber-400/30"
                >
                  <span className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-[#F59E0B]" />
                </motion.span>
              )}
              <Settings
                className={`relative z-10 h-[18px] w-[18px] shrink-0 ${
                  isSettingsView
                    ? "text-amber-600 dark:text-amber-400"
                    : "text-slate-400 dark:text-slate-500"
                }`}
              />
              <span className="relative z-10">Settings</span>
            </Link>
          </div>
        </div>

        {/* Bottom Academic Snapshot */}
        <button
          type="button"
          onClick={() => profile?.openProfile("academic")}
          className="w-full text-left rounded-[16px] bg-[#F8FAFC] dark:bg-[#11151C] hover:bg-slate-100/75 dark:hover:bg-[#161C26] border border-[#E2E8F0] dark:border-white/[0.08] p-3.5 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center rounded-full bg-amber-100/80 dark:bg-amber-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-amber-800 dark:text-amber-300">
              SEM-{paddedSem}
            </span>
            <span className="font-mono text-[10.5px] font-bold text-[#171B2A] dark:text-slate-100 tabular-nums">
              {overallProgress.percentage}%
            </span>
          </div>
          <p className="mt-1.5 text-xs font-semibold text-[#171B2A] dark:text-slate-100 truncate">
            {universityName} · {departmentCode}
          </p>
          <p className="mt-0.5 text-[11px] text-[#64748B] dark:text-slate-400 truncate">
            {collegeName}
          </p>
          <div className="mt-2 h-1.5 w-full rounded-full bg-slate-200/80 dark:bg-white/10 overflow-hidden">
            <div
              style={{ width: `${overallProgress.percentage}%` }}
              className="h-full rounded-full bg-gradient-to-r from-[#F59E0B] to-[#10B981] transition-all duration-500"
            />
          </div>
        </button>
      </aside>

      {/* ================================================================ */}
      {/* COLUMN 2 (Center): Floating Main Body hosting ALL Workspace Pages*/}
      {/* ================================================================ */}
      <main
        className={`relative flex-1 min-w-0 min-h-0 overflow-hidden bg-[#F8FAFC] dark:bg-[#11151C] mx-2.5 mb-2.5 sm:mx-5 sm:mb-4 lg:ml-0 lg:my-4 rounded-[20px] sm:rounded-[24px] lg:rounded-[26px] border border-[#E2E8F0]/90 dark:border-white/[0.07] shadow-[0_12px_36px_-14px_rgba(15,23,42,0.06)] dark:shadow-[0_18px_42px_-16px_rgba(0,0,0,0.6)] px-4 pt-3.5 pb-2.5 sm:px-5 sm:pt-4 sm:pb-4 lg:px-7 lg:pt-6 lg:pb-5 flex flex-col transition-[margin] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          rightRailOpen ? "lg:mr-0" : "lg:mr-5"
        }`}
      >
        {/* Top Header / Floating Desktop Utility Controls */}
        <div
          className={
            hasTopBackHeader
              ? "flex items-center justify-between gap-4 shrink-0 mb-2.5"
              : "hidden lg:flex items-center gap-2 lg:absolute lg:right-7 lg:top-6 z-30"
          }
        >
          {subpageNav ? (
            <Link
              href={subpageNav.backHref}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#64748B] dark:text-slate-400 hover:text-[#171B2A] dark:hover:text-slate-100 transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>{subpageNav.backLabel}</span>
            </Link>
          ) : isSettingsView ? (
            <Link
              href="/app/dashboard"
              onClick={(e) => handleDashboardLinkClick("/app/dashboard", e)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#64748B] dark:text-slate-400 hover:text-[#171B2A] dark:hover:text-slate-100 transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back</span>
            </Link>
          ) : null}

          {/* Desktop Theme Switcher + Notification Bell + Swipe Right-Rail Toggle */}
          <div className="relative hidden lg:flex items-center gap-2.5 shrink-0">
            <ThemeToggleButton
              size="md"
              onBeforeToggle={() => setBellOpen(false)}
            />

            <button
              type="button"
              onClick={() => setBellOpen((v) => !v)}
              aria-label="Notifications"
              aria-expanded={bellOpen}
              className="relative h-[42px] w-[42px] rounded-[12px] bg-white dark:bg-[#161C26] border border-[#E2E8F0] dark:border-white/[0.09] hover:border-slate-300 dark:hover:border-white/20 flex items-center justify-center text-[#171B2A] dark:text-slate-200 shadow-[0_2px_10px_-2px_rgba(15,23,42,0.04)] dark:shadow-none transition-colors cursor-pointer"
            >
              <Bell className="h-[18px] w-[18px]" />
              {realtimeUpdates.length > 0 && (
                <span className="absolute -top-1 -right-1 h-4 min-w-4 px-1 rounded-full bg-rose-500 text-white font-mono text-[9.5px] font-bold flex items-center justify-center">
                  {realtimeUpdates.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setRightRailOpen((v) => !v)}
              aria-label={
                rightRailOpen ? "Hide profile panel" : "Show profile panel"
              }
              aria-expanded={rightRailOpen}
              title={rightRailOpen ? "Hide side panel" : "Show side panel"}
              className={`h-[42px] w-[42px] rounded-[12px] border flex items-center justify-center shadow-[0_2px_10px_-2px_rgba(15,23,42,0.04)] dark:shadow-none transition-colors cursor-pointer ${
                rightRailOpen
                  ? "bg-[#FFFBEB] dark:bg-amber-500/15 border-amber-300/80 dark:border-amber-400/35 text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-500/20"
                  : "bg-white dark:bg-[#161C26] border-[#E2E8F0] dark:border-white/[0.09] text-[#64748B] dark:text-slate-300 hover:text-[#171B2A] dark:hover:text-white hover:border-slate-300 dark:hover:border-white/20"
              }`}
            >
              {rightRailOpen ? (
                <PanelRightClose className="h-[18px] w-[18px]" />
              ) : (
                <PanelRightOpen className="h-[18px] w-[18px]" />
              )}
            </button>

            {bellOpen && (
              <div className="qoncepto-liquid-glass absolute right-0 top-[calc(100%+10px)] z-30 w-72 overflow-hidden rounded-[20px] p-3.5 text-[#171B2A] dark:text-slate-100">
                <div className="flex items-center justify-between pb-2 mb-2 border-b border-[#E2E8F0]/80 dark:border-white/[0.08]">
                  <span className="text-xs font-bold text-[#171B2A] dark:text-slate-100">
                    Notifications
                  </span>
                  <button
                    type="button"
                    onClick={() => setBellOpen(false)}
                    className="text-[11px] font-medium text-[#64748B] dark:text-slate-400 hover:text-[#171B2A] dark:hover:text-slate-100 cursor-pointer"
                  >
                    Close
                  </button>
                </div>
                {!broadcastsEnabled ? (
                  <p className="py-3 text-center text-xs leading-relaxed text-[#64748B] dark:text-slate-400">
                    Live batch broadcasts are turned off in Settings.
                  </p>
                ) : hasPurchasedBatch ? (
                  realtimeUpdates.length > 0 ? (
                    <div className="space-y-2 max-h-56 overflow-y-auto">
                      {realtimeUpdates.slice(0, 4).map((item) => (
                        <Link
                          key={item.id}
                          href={item.href}
                          onClick={() => setBellOpen(false)}
                          className="block rounded-[10px] bg-[#F8FAFC] dark:bg-[#11151C] hover:bg-amber-50/70 dark:hover:bg-white/[0.06] p-2.5 transition-colors"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-xs font-semibold text-[#171B2A] dark:text-slate-100 truncate">
                              {item.subjectName}
                            </p>
                            <span className="font-mono text-[10px] text-slate-400 shrink-0">
                              {formatRelativeTime(item.createdAt)}
                            </span>
                          </div>
                          <p className="mt-0.5 text-[11px] text-[#64748B] dark:text-slate-400 line-clamp-2">
                            {item.title}
                          </p>
                        </Link>
                      ))}
                    </div>
                  ) : (
                    <p className="py-3 text-center text-xs text-[#64748B] dark:text-slate-400">
                      All caught up for your Sem {semesterNumber} batch.
                    </p>
                  )
                ) : (
                  <p className="py-3 text-center text-xs leading-relaxed text-[#64748B] dark:text-slate-400">
                    Batch upload alerts are only active for purchased semester
                    batches.
                  </p>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Mobile / Tablet Compact Horizontal Navigation Strip */}
        {(() => {
          const mobileNavStrip =
            !isSettingsView && !subpageNav ? (
              <div className="lg:hidden no-scrollbar flex items-center gap-1.5 overflow-x-auto py-0.5 mb-3.5 shrink-0">
                {PRIMARY_NAV_ITEMS.map((item) => {
                  const isActive = activeTab === item.id;
                  return (
                    <Link
                      key={item.id}
                      href={item.href}
                      onClick={(e) => handleDashboardLinkClick(item.href, e)}
                      className={`px-3 py-1 rounded-full text-[11.5px] whitespace-nowrap transition-colors ${
                        isActive
                          ? "bg-[#FFFBEB] dark:bg-amber-500/15 border border-amber-300/90 dark:border-amber-400/45 text-amber-900 dark:text-amber-200 font-bold shadow-[0_2px_8px_-2px_rgba(245,158,11,0.2)]"
                          : "bg-white dark:bg-[#161C26] border border-[#E2E8F0] dark:border-white/[0.08] text-[#64748B] dark:text-slate-300 font-semibold active:bg-slate-50 dark:active:bg-[#1E2636]"
                      }`}
                    >
                      {item.shortLabel}
                    </Link>
                  );
                })}
                <Link
                  href="/app/dashboard?tab=explore"
                  onClick={(e) =>
                    handleDashboardLinkClick("/app/dashboard?tab=explore", e)
                  }
                  className={`px-3 py-1 rounded-full text-[11.5px] whitespace-nowrap transition-colors ${
                    activeTab === "explore"
                      ? "bg-[#FFFBEB] dark:bg-amber-500/15 border border-amber-300/90 dark:border-amber-400/45 text-amber-900 dark:text-amber-200 font-bold shadow-[0_2px_8px_-2px_rgba(245,158,11,0.2)]"
                      : "bg-white dark:bg-[#161C26] border border-[#E2E8F0] dark:border-white/[0.08] text-[#64748B] dark:text-slate-300 font-semibold active:bg-slate-50 dark:active:bg-[#1E2636]"
                  }`}
                >
                  Explore
                </Link>
              </div>
            ) : null;

          if (showGreetingHeader) {
            return (
              <div
                ref={greetingScrollRef}
                className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain -mx-4 sm:-mx-5 lg:-mx-7 px-4 sm:px-5 lg:px-7 pb-4 sm:pb-6 flex flex-col"
              >
                {/* Greeting Header scrolls away until My Courses / Explore Courses sticks at top */}
                <div className="shrink-0 pt-0.5 pb-3.5 sm:pb-5 lg:pb-6 lg:pr-[168px]">
                  <h1 className="text-[21px] font-semibold tracking-[-0.02em] text-[#171B2A] dark:text-slate-100 leading-tight flex items-center gap-2">
                    <span className="truncate">Hello {liveFirstName}</span>
                    <span aria-hidden="true" className="shrink-0">
                      👋
                    </span>
                  </h1>
                  <p className="mt-1 text-[12.5px] text-[#64748B] dark:text-slate-400">
                    Let&apos;s continue your preparation from here.
                  </p>
                </div>

                {mobileNavStrip}

                {children}
              </div>
            );
          }

          return (
            <>
              {mobileNavStrip}
              <div
                className={
                  isFixedHeaderView
                    ? "flex-1 min-h-0 flex flex-col overflow-hidden"
                    : "flex-1 min-h-0 flex flex-col overflow-y-auto overscroll-contain -mx-2.5 sm:-mx-4 px-2.5 sm:px-4 pt-0.5 pb-4 sm:pb-6"
                }
              >
                {children}
              </div>
            </>
          );
        })()}
      </main>

      {/* ================================================================ */}
      {/* COLUMN 3 (Right Rail): Desktop-Only Swipe-In / Swipe-Out Rail    */}
      {/* ================================================================ */}
      <aside
        aria-hidden={!rightRailOpen}
        className={`hidden lg:block bg-white dark:bg-[#0C1014] shrink-0 overflow-hidden transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          rightRailOpen ? "lg:w-[328px]" : "lg:w-0"
        }`}
      >
        <div
          className={`w-full lg:w-[328px] h-full px-5 pb-8 pt-4 sm:px-6 lg:px-8 lg:py-9 flex flex-col gap-7 min-h-0 transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            rightRailOpen
              ? "lg:translate-x-0 lg:opacity-100"
              : "lg:translate-x-10 lg:opacity-0 lg:pointer-events-none"
          }`}
        >
          {/* Student Identity Block — Clicking Avatar Opens View/Edit Profile */}
          <div className="flex flex-col items-center text-center pb-7 border-b border-slate-100 dark:border-white/[0.08]">
            <button
              type="button"
              onClick={handleOpenProfile}
              title="View or edit profile"
              aria-label="Open student profile and settings"
              className="group relative h-[92px] w-[92px] rounded-full cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
            >
              <span
                className={`flex h-full w-full items-center justify-center rounded-full overflow-hidden ${avatarColorClass} text-2xl font-extrabold ring-[3px] ring-white dark:ring-[#0C1014] shadow-[0_0_0_5px_rgba(148,163,184,0.2)] dark:shadow-[0_0_0_5px_rgba(255,255,255,0.08)] transition-transform duration-200 group-hover:scale-[1.03]`}
              >
                {liveAvatarUrl ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={liveAvatarUrl}
                    alt={liveName}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  initials
                )}
              </span>

              <span className="absolute bottom-0 right-0 flex h-7 w-7 items-center justify-center rounded-full bg-white dark:bg-[#161C26] border border-[#E2E8F0] dark:border-white/15 text-amber-600 dark:text-amber-400 shadow-sm transition-transform duration-200 group-hover:scale-110">
                <Pencil className="h-3.5 w-3.5" />
              </span>
            </button>

            <h2 className="mt-4 text-[17px] font-extrabold tracking-[-0.015em] text-[#171B2A] dark:text-slate-100 leading-tight truncate max-w-full px-2">
              {liveName}
            </h2>
            <p className="mt-1 text-[12.5px] text-[#64748B] dark:text-slate-400 truncate max-w-full px-2">
              {liveEmail}
            </p>
            {livePhone && (
              <p className="mt-0.5 font-mono text-[12px] text-[#64748B] dark:text-slate-400 truncate max-w-full px-2 tabular-nums">
                {livePhone}
              </p>
            )}
          </div>

          {/* Real-Time Batch Updates Broadcaster */}
          <div className="flex-1 min-h-0 flex flex-col">
            <div className="flex items-center justify-between gap-2 mb-4 px-0.5">
              <h3 className="text-[16.5px] font-extrabold tracking-[-0.015em] text-[#171B2A] dark:text-slate-100">
                Updates
              </h3>

              {!broadcastsEnabled ? (
                <span className="font-mono text-[10.5px] font-medium text-slate-400 dark:text-slate-500">
                  Off
                </span>
              ) : hasPurchasedBatch ? (
                <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  <span>
                    {realtimeUpdates.length > 0
                      ? `${realtimeUpdates.length} Live`
                      : "Live"}
                  </span>
                </span>
              ) : (
                <span className="font-mono text-[10.5px] font-medium text-slate-400 dark:text-slate-500">
                  Free Access
                </span>
              )}
            </div>

            {!broadcastsEnabled ? (
              <div className="rounded-[16px] border border-dashed border-[#E2E8F0] dark:border-white/12 bg-[#F8FAFC] dark:bg-[#11151C] px-4 py-6 text-center">
                <div className="mx-auto flex h-9 w-9 items-center justify-center rounded-full bg-white dark:bg-[#161C26] border border-[#E2E8F0] dark:border-white/10 text-slate-400">
                  <BellOff className="h-4 w-4" />
                </div>
                <p className="mt-3 text-xs font-bold text-[#171B2A] dark:text-slate-100">
                  Updates disabled
                </p>
                <p className="mt-1 text-[11.5px] leading-relaxed text-[#64748B] dark:text-slate-400">
                  Enable Live Batch Broadcasts in Settings to resume real-time
                  upload alerts.
                </p>
              </div>
            ) : !hasPurchasedBatch ? (
              <div className="rounded-[16px] border border-dashed border-[#E2E8F0] dark:border-white/12 bg-[#F8FAFC] dark:bg-[#11151C] px-4 py-6 text-center">
                <div className="mx-auto flex h-9 w-9 items-center justify-center rounded-full bg-white dark:bg-[#161C26] border border-[#E2E8F0] dark:border-white/10 text-slate-400">
                  <BellOff className="h-4 w-4" />
                </div>
                <p className="mt-3 text-xs font-bold text-[#171B2A] dark:text-slate-100">
                  No batch updates
                </p>
                <p className="mt-1 text-[11.5px] leading-relaxed text-[#64748B] dark:text-slate-400">
                  Live alerts for newly uploaded chapter notes and video
                  lectures appear here when you enroll in a semester batch.
                </p>
              </div>
            ) : realtimeUpdates.length > 0 ? (
              <div className="space-y-3 overflow-y-auto pr-0.5">
                {realtimeUpdates.slice(0, 6).map((item) => {
                  const style = UPDATE_STYLE[item.type] ?? UPDATE_STYLE.notes;
                  return (
                    <Link
                      key={item.id}
                      href={item.href}
                      className={`group block rounded-[14px] p-3.5 border-l-4 transition-transform duration-150 hover:-translate-y-0.5 ${style.cardCls}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`font-mono text-[10px] font-bold uppercase tracking-wider ${style.labelCls}`}
                        >
                          {item.subjectCode} · {style.label}
                        </span>
                        <span className="font-mono text-[10.5px] font-medium text-[#64748B] dark:text-slate-400 tabular-nums shrink-0">
                          {formatRelativeTime(item.createdAt)}
                        </span>
                      </div>
                      <p className="mt-1.5 text-[12.5px] font-semibold leading-snug text-[#171B2A] dark:text-slate-100 group-hover:text-slate-950 dark:group-hover:text-white line-clamp-2">
                        {item.title}
                      </p>
                    </Link>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-[16px] border border-[#E2E8F0] dark:border-white/[0.08] bg-[#F8FAFC] dark:bg-[#11151C] px-4 py-6 text-center">
                <div className="mx-auto flex h-9 w-9 items-center justify-center rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                  <Radio className="h-4 w-4" />
                </div>
                <p className="mt-3 text-xs font-bold text-[#171B2A] dark:text-slate-100">
                  Listening for batch updates
                </p>
                <p className="mt-1 text-[11.5px] leading-relaxed text-[#64748B] dark:text-slate-400">
                  Whenever new notes or video lectures are uploaded for your
                  Semester {semesterNumber} batch, they will broadcast here in
                  real time.
                </p>
              </div>
            )}
          </div>
        </div>
      </aside>
    </div>
  );
}

export function StudentWorkspaceFrame(props: StudentWorkspaceFrameProps) {
  return (
    <Suspense fallback={<>{props.children}</>}>
      <StudentWorkspaceFrameInner {...props} />
    </Suspense>
  );
}
