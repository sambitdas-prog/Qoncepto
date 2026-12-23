"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  Layers,
  Lock,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import {
  initiateCourseCheckout,
  verifyCashfreeOrderStatus,
} from "@/app/app/checkout-actions";
import type { ExploreCourseItem } from "@/lib/academic/course-catalog";

type CashfreeCheckoutResult = {
  error?: { message?: string };
  redirect?: boolean;
  paymentDetails?: { paymentMessage?: string };
};

type CashfreeSdkInstance = {
  checkout: (options: {
    paymentSessionId: string;
    redirectTarget?: "_modal" | "_self" | "_blank";
  }) => Promise<CashfreeCheckoutResult>;
};

declare global {
  interface Window {
    Cashfree?: (config: { mode: "sandbox" | "production" }) => CashfreeSdkInstance;
  }
}

const CASHFREE_SDK_URL = "https://sdk.cashfree.com/js/v3/cashfree.js";
let cashfreeSdkPromise: Promise<void> | null = null;

function loadCashfreeSdk(): Promise<void> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Browser environment required."));
  }
  if (typeof window.Cashfree === "function") {
    return Promise.resolve();
  }
  if (!cashfreeSdkPromise) {
    cashfreeSdkPromise = new Promise<void>((resolve, reject) => {
      const existing = document.querySelector<HTMLScriptElement>(
        `script[src="${CASHFREE_SDK_URL}"]`
      );
      if (existing) {
        existing.addEventListener("load", () => resolve(), { once: true });
        existing.addEventListener(
          "error",
          () => {
            cashfreeSdkPromise = null;
            reject(new Error("Failed to load Cashfree Checkout SDK."));
          },
          { once: true }
        );
        return;
      }
      const script = document.createElement("script");
      script.src = CASHFREE_SDK_URL;
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => {
        cashfreeSdkPromise = null;
        reject(new Error("Failed to load Cashfree Checkout SDK."));
      };
      document.head.appendChild(script);
    });
  }
  return cashfreeSdkPromise;
}

type CheckoutFeedback = {
  tone: "success" | "info" | "error";
  message: string;
  showCoursesLink?: boolean;
};

type CatalogFilter = "all" | "semester" | "year";

export interface ExploreCoursesSectionProps {
  semesterNumber: number;
  courses: ExploreCourseItem[];
}

const SPRING_SNAPPY = { type: "spring" as const, stiffness: 360, damping: 28 };
const SPRING_MORPH = {
  type: "spring" as const,
  stiffness: 320,
  damping: 30,
  mass: 0.85,
};

interface CardThemePalette {
  bg: string;
  scrim: string;
  glow: string;
}

const DEFAULT_CARD_THEMES: ReadonlyArray<CardThemePalette> = [
  {
    bg: "linear-gradient(155deg, #6E5BFF 0%, #4E39E2 48%, #2E1F7A 100%)",
    scrim:
      "linear-gradient(to top, rgba(24,14,68,0.96) 0%, rgba(34,20,92,0.82) 38%, rgba(44,28,116,0.22) 68%, transparent 100%)",
    glow: "rgba(91, 77, 255, 0.72)",
  },
  {
    bg: "linear-gradient(155deg, #1E9E89 0%, #127164 48%, #0A3E3A 100%)",
    scrim:
      "linear-gradient(to top, rgba(7,40,36,0.96) 0%, rgba(11,56,50,0.82) 38%, rgba(16,74,66,0.22) 68%, transparent 100%)",
    glow: "rgba(18, 128, 112, 0.68)",
  },
  {
    bg: "linear-gradient(155deg, #E2872C 0%, #B75617 48%, #5D270B 100%)",
    scrim:
      "linear-gradient(to top, rgba(64,25,6,0.96) 0%, rgba(86,36,10,0.82) 38%, rgba(110,48,14,0.22) 68%, transparent 100%)",
    glow: "rgba(196, 102, 28, 0.65)",
  },
  {
    bg: "linear-gradient(155deg, #3A82F6 0%, #1D55C4 48%, #102B66 100%)",
    scrim:
      "linear-gradient(to top, rgba(11,30,74,0.96) 0%, rgba(17,44,104,0.82) 38%, rgba(25,60,136,0.22) 68%, transparent 100%)",
    glow: "rgba(45, 112, 232, 0.68)",
  },
];

const MASK_BOTTOM_FADE =
  "linear-gradient(to top, rgba(0,0,0,1) 0%, rgba(0,0,0,0.96) 40%, rgba(0,0,0,0.45) 66%, transparent 100%)";

function getCardTheme(course: ExploreCourseItem): CardThemePalette {
  const idx =
    ((course.academicYear - 1) * 2 + (course.planType === "year" ? 1 : 0)) %
    DEFAULT_CARD_THEMES.length;
  return DEFAULT_CARD_THEMES[Math.max(0, idx)];
}

function formatInr(amount: number): string {
  return `₹${amount.toLocaleString("en-IN")}`;
}

function formatSemesterScope(semesters: number[]): string {
  return semesters
    .map((s) => `SEM-${String(s).padStart(2, "0")}`)
    .join(" + ");
}

function ModalCourseBanner({
  course,
  onClose,
}: {
  course: ExploreCourseItem;
  onClose: () => void;
}) {
  const theme = getCardTheme(course);
  const tagLabel = course.planType === "year" ? "Full Year" : "Single Sem";
  const hasThumbnail = Boolean(course.thumbnailUrl);

  return (
    <div className="shrink-0">
      <motion.div
        layoutId={`course-hero-${course.id}`}
        transition={SPRING_MORPH}
        className={`relative w-full overflow-hidden bg-slate-900 ${
          hasThumbnail
            ? "aspect-video max-h-[225px] sm:max-h-[300px]"
            : "aspect-[16/8.2] sm:aspect-[16/6.4]"
        }`}
      >
        {hasThumbnail ? (
          <>
            {/* Ambient blurred edge fill so uncropped thumbnails frame seamlessly */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={course.thumbnailUrl!}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              className="pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover blur-2xl brightness-[0.42] saturate-150"
            />
            {/* Full uncropped thumbnail — 100% visible without cropping */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={course.thumbnailUrl!}
              alt={course.title}
              referrerPolicy="no-referrer"
              className="relative z-[1] h-full w-full object-contain"
            />
            {/* Top floating pills + close button */}
            <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-center justify-between gap-2 p-3 sm:p-4 bg-gradient-to-b from-black/45 to-transparent">
              <div className="flex items-center gap-1.5">
                <span className="inline-flex items-center rounded-full bg-black/40 backdrop-blur-md border border-white/20 px-2.5 py-0.5 text-[10px] sm:text-[10.5px] font-semibold text-white">
                  {tagLabel}
                </span>
                <span className="inline-flex items-center rounded-full bg-black/35 backdrop-blur-md border border-white/15 px-2.5 py-0.5 font-mono text-[9.5px] sm:text-[10px] font-semibold text-white/95">
                  {formatSemesterScope(course.semesterNumbers)}
                  {course.departmentLabel ? ` · ${course.departmentLabel}` : ""}
                </span>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close course details"
                className="pointer-events-auto h-8 w-8 rounded-full bg-black/45 hover:bg-black/65 backdrop-blur-md border border-white/20 flex items-center justify-center text-white transition-colors cursor-pointer shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </>
        ) : (
          <>
            <div
              aria-hidden="true"
              style={{ background: theme.bg }}
              className="absolute inset-0"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-white/20 blur-3xl"
            />
            <div
              aria-hidden="true"
              style={{ background: theme.scrim }}
              className="pointer-events-none absolute inset-0"
            />

            <div className="relative z-10 flex h-full flex-col justify-between p-3.5 sm:p-5 text-white">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="inline-flex items-center rounded-full bg-black/30 backdrop-blur-md border border-white/20 px-2.5 py-0.5 text-[10px] sm:text-[10.5px] font-semibold text-white">
                    {tagLabel}
                  </span>
                  <span className="inline-flex items-center rounded-full bg-black/25 backdrop-blur-md border border-white/15 px-2.5 py-0.5 font-mono text-[9.5px] sm:text-[10px] font-semibold text-white/90">
                    {formatSemesterScope(course.semesterNumbers)}
                    {course.departmentLabel ? ` · ${course.departmentLabel}` : ""}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close course details"
                  className="h-8 w-8 rounded-full bg-black/35 hover:bg-black/55 backdrop-blur-md border border-white/20 flex items-center justify-center text-white transition-colors cursor-pointer shrink-0"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div>
                <h3 className="text-[17.5px] sm:text-xl font-extrabold tracking-[-0.02em] leading-tight text-white">
                  {course.title}
                </h3>
                <p className="mt-0.5 text-[11.5px] sm:text-xs font-medium text-white/80 tabular-nums">
                  {course.subjects.length}{" "}
                  {course.subjects.length === 1 ? "Subject" : "Subjects"} |{" "}
                  {course.validityMonths} Months
                </p>
              </div>
            </div>
          </>
        )}
      </motion.div>

      {/* Clean title strip below uncropped custom thumbnail so artwork stays 100% unobstructed */}
      {hasThumbnail && (
        <div className="px-4 sm:px-6 pt-3.5 pb-2 border-b border-[#E2E8F0]/70 dark:border-white/[0.06]">
          <h3 className="text-[17px] sm:text-[19px] font-extrabold tracking-[-0.02em] leading-snug text-[#171B2A] dark:text-slate-100">
            {course.title}
          </h3>
          <p className="mt-0.5 font-mono text-[11px] sm:text-xs font-medium text-[#64748B] dark:text-slate-400 tabular-nums">
            {course.subjects.length}{" "}
            {course.subjects.length === 1 ? "Subject" : "Subjects"} |{" "}
            {course.validityMonths} Months
          </p>
        </div>
      )}
    </div>
  );
}

function CourseCard({
  course,
  isBuying = false,
  className = "",
  onSelect,
  onBuyNow,
}: {
  course: ExploreCourseItem;
  isBuying?: boolean;
  className?: string;
  onSelect: (course: ExploreCourseItem) => void;
  onBuyNow: (course: ExploreCourseItem) => void;
}) {
  const isAvailable = course.priceInr !== null;
  const theme = getCardTheme(course);
  const tagLabel = course.planType === "year" ? "Full Year" : "Single Sem";
  const subjectsLabel = `${course.subjects.length} ${
    course.subjects.length === 1 ? "Subject" : "Subjects"
  } | ${course.validityMonths} Months`;

  return (
    <div
      className={`group relative h-[238px] sm:h-[316px] transition-transform duration-300 ease-out hover:-translate-y-1.5 ${className}`}
    >
      {/* Dynamic under-card ambient glow matching uploaded thumbnail or default theme */}
      {course.thumbnailUrl ? (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img
          src={course.thumbnailUrl}
          alt=""
          aria-hidden="true"
          loading="lazy"
          referrerPolicy="no-referrer"
          className="pointer-events-none absolute -bottom-2.5 inset-x-4 h-10 w-[calc(100%-2rem)] rounded-full object-cover object-bottom blur-xl opacity-50 group-hover:opacity-80 saturate-150 transition-opacity duration-300"
        />
      ) : (
        <span
          aria-hidden="true"
          style={{ background: theme.glow }}
          className="pointer-events-none absolute -bottom-2.5 inset-x-5 h-9 rounded-full blur-xl opacity-40 group-hover:opacity-70 transition-opacity duration-300"
        />
      )}

      {/* Main Immersive Card Surface (Shared-Element layoutId Source) */}
      <motion.div
        layoutId={`course-card-${course.id}`}
        transition={SPRING_MORPH}
        onClick={() => onSelect(course)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onSelect(course);
          }
        }}
        className="relative z-10 h-full w-full overflow-hidden rounded-[20px] sm:rounded-[22px] border border-white/15 dark:border-white/[0.12] bg-slate-900 shadow-[0_10px_28px_-12px_rgba(15,23,42,0.28)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5B4DFF] focus-visible:ring-offset-2"
      >
        {/* Layer 1: Full-Bleed Thumbnail or Curated Atmospheric Gradient (Shared Hero Element) */}
        <motion.div
          layoutId={`course-hero-${course.id}`}
          transition={SPRING_MORPH}
          className="absolute inset-0"
        >
          {course.thumbnailUrl ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={course.thumbnailUrl}
                alt={course.title}
                loading="lazy"
                referrerPolicy="no-referrer"
                className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.05]"
              />

              {/* Layer 2A: Auto-Color-Matched Blurred Bottom Reflection (Adapts to ANY Uploaded Thumbnail) */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={course.thumbnailUrl}
                alt=""
                aria-hidden="true"
                loading="lazy"
                referrerPolicy="no-referrer"
                style={{
                  filter: "blur(22px) saturate(1.55) brightness(0.36)",
                  maskImage: MASK_BOTTOM_FADE,
                  WebkitMaskImage: MASK_BOTTOM_FADE,
                }}
                className="pointer-events-none absolute inset-0 h-full w-full scale-125 object-cover object-bottom"
              />

              {/* Crisp readability glaze */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/62 via-black/22 to-transparent"
              />
            </>
          ) : (
            <>
              <div
                aria-hidden="true"
                style={{ background: theme.bg }}
                className="absolute inset-0 transition-transform duration-500 ease-out group-hover:scale-[1.04]"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -right-12 -top-12 h-44 w-44 rounded-full bg-white/22 blur-3xl"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -left-10 top-12 h-32 w-32 rounded-full bg-white/10 blur-2xl"
              />
              <div
                aria-hidden="true"
                style={{ background: theme.scrim }}
                className="pointer-events-none absolute inset-0"
              />
            </>
          )}
        </motion.div>

        {/* Layer 3: Foreground Content */}
        <div className="relative z-10 flex h-full flex-col justify-between p-3 sm:p-4 text-white">
          {/* Top Tag Row: Single Sem / Full Year tag only (+ Purchased pill if owned) */}
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center rounded-full bg-black/28 backdrop-blur-md border border-white/20 px-2.5 py-0.5 text-[10px] sm:text-[10.5px] font-semibold tracking-wide text-white/95">
              {tagLabel}
            </span>

            {course.isPurchased && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/90 backdrop-blur-md px-2 py-0.5 text-[9.5px] sm:text-[10px] font-bold text-white shadow-xs">
                <CheckCircle2 className="h-3 w-3" />
                <span className="hidden sm:inline">Purchased</span>
              </span>
            )}
          </div>

          {/* Bottom Content Stack */}
          <div>
            <h3 className="text-[14px] sm:text-[17.5px] font-extrabold tracking-[-0.02em] leading-snug text-white drop-shadow-[0_1px_6px_rgba(0,0,0,0.28)]">
              {course.title}
            </h3>

            <p className="mt-0.5 text-[10.5px] sm:text-[12px] font-medium text-white/80 tabular-nums">
              {subjectsLabel}
            </p>

            {/* Price Line */}
            <div className="mt-1.5 sm:mt-2 min-h-[20px] sm:min-h-[24px] flex items-baseline gap-1.5">
              {course.isPurchased ? (
                <span className="text-[11px] sm:text-[12px] font-semibold text-emerald-300">
                  Active in My Courses
                </span>
              ) : isAvailable ? (
                <>
                  <span className="font-mono text-[15px] sm:text-[18px] font-extrabold tracking-tight text-white tabular-nums">
                    {formatInr(course.priceInr!)}
                  </span>
                  {course.originalPriceInr &&
                    course.originalPriceInr > course.priceInr! && (
                      <span className="font-mono text-[11px] sm:text-[12px] font-medium text-white/60 line-through tabular-nums">
                        {formatInr(course.originalPriceInr)}
                      </span>
                    )}
                </>
              ) : (
                <span className="font-mono text-[11px] sm:text-[11.5px] font-semibold text-white/75">
                  Launching Soon
                </span>
              )}
            </div>

            {/* Translucent Dark-Glass Full-Width CTA Bar */}
            {course.isPurchased ? (
              <Link
                href="/app/dashboard?tab=courses"
                onClick={(e) => e.stopPropagation()}
                className="mt-2.5 sm:mt-3 w-full flex items-center justify-between rounded-[11px] sm:rounded-[12px] bg-black/32 hover:bg-black/48 backdrop-blur-md border border-white/18 px-3 sm:px-3.5 py-2 sm:py-2.5 text-[11.5px] sm:text-[12.5px] font-semibold text-white transition-all"
              >
                <span>Open Course</span>
                <ChevronRight className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-white/85" />
              </Link>
            ) : isAvailable ? (
              <button
                type="button"
                disabled={isBuying}
                onClick={(e) => {
                  e.stopPropagation();
                  onBuyNow(course);
                }}
                className="mt-2.5 sm:mt-3 w-full flex items-center justify-between rounded-[11px] sm:rounded-[12px] bg-black/32 hover:bg-black/48 active:scale-[0.98] disabled:opacity-60 backdrop-blur-md border border-white/18 px-3 sm:px-3.5 py-2 sm:py-2.5 text-[11.5px] sm:text-[12.5px] font-semibold text-white transition-all cursor-pointer"
              >
                <span>{isBuying ? "Unlocking..." : "Buy Now"}</span>
                <ChevronRight className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-white/85" />
              </button>
            ) : (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelect(course);
                }}
                className="mt-2.5 sm:mt-3 w-full flex items-center justify-between rounded-[11px] sm:rounded-[12px] bg-black/28 hover:bg-black/42 active:scale-[0.98] backdrop-blur-md border border-white/15 px-3 sm:px-3.5 py-2 sm:py-2.5 text-[11.5px] sm:text-[12.5px] font-semibold text-white/90 transition-all cursor-pointer"
              >
                <span>Explore Now</span>
                <ChevronRight className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-white/75" />
              </button>
            )}
          </div>
        </div>
      </motion.div>
    </div>
  );
}

export function ExploreCoursesSection({
  semesterNumber,
  courses,
}: ExploreCoursesSectionProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const verifiedReturnOrderRef = useRef<string | null>(null);
  const [filter, setFilter] = useState<CatalogFilter>("all");
  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null);
  const [buyingCourseId, setBuyingCourseId] = useState<string | null>(null);
  const [locallyUnlockedSemesters, setLocallyUnlockedSemesters] = useState<
    number[]
  >([]);
  const [feedback, setFeedback] = useState<CheckoutFeedback | null>(null);
  const [isPending, startTransition] = useTransition();

  const academicYear = Math.ceil(semesterNumber / 2);
  const paddedSem = String(semesterNumber).padStart(2, "0");

  // Handle Cashfree hosted redirect return (?tab=explore&cf_order=qnc_...)
  const returnOrderId = searchParams.get("cf_order");
  useEffect(() => {
    if (!returnOrderId || verifiedReturnOrderRef.current === returnOrderId) {
      return;
    }
    verifiedReturnOrderRef.current = returnOrderId;
    startTransition(async () => {
      setFeedback({ tone: "info", message: "Verifying your Cashfree payment..." });
      const verification = await verifyCashfreeOrderStatus(returnOrderId);
      if (!verification.ok) {
        setFeedback({ tone: "error", message: verification.message });
      } else if (verification.status === "paid") {
        if (verification.unlockedSemesters?.length) {
          setLocallyUnlockedSemesters((prev) =>
            Array.from(
              new Set([...prev, ...(verification.unlockedSemesters ?? [])])
            )
          );
        }
        setFeedback({
          tone: "success",
          message: verification.message,
          showCoursesLink: true,
        });
        router.replace("/app/dashboard?tab=explore");
        router.refresh();
      } else if (verification.status === "pending") {
        setFeedback({ tone: "info", message: verification.message });
      } else {
        setFeedback({ tone: "error", message: verification.message });
      }
    });
  }, [returnOrderId, router]);

  // Merge server purchase state with immediate verified unlocks
  const resolvedCourses = useMemo(() => {
    if (locallyUnlockedSemesters.length === 0) return courses;
    const unlockedSet = new Set(locallyUnlockedSemesters);
    return courses.map((course) => {
      if (course.isPurchased) return course;
      const mergedOwned = Array.from(
        new Set([
          ...course.ownedSemesters,
          ...course.semesterNumbers.filter((s) => unlockedSet.has(s)),
        ])
      );
      const isPurchased =
        course.semesterNumbers.length > 0 &&
        mergedOwned.length === course.semesterNumbers.length;
      return isPurchased
        ? { ...course, isPurchased: true, ownedSemesters: mergedOwned }
        : course;
    });
  }, [courses, locallyUnlockedSemesters]);

  const selectedCourse = useMemo(
    () => resolvedCourses.find((c) => c.id === selectedCourseId) ?? null,
    [resolvedCourses, selectedCourseId]
  );

  useEffect(() => {
    if (!selectedCourseId) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSelectedCourseId(null);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedCourseId]);

  const recommendedCourses = useMemo(
    () =>
      resolvedCourses
        .filter((c) => c.isRecommended)
        .sort((a, b) =>
          a.planType === "semester" ? -1 : b.planType === "semester" ? 1 : 0
        ),
    [resolvedCourses]
  );

  const otherCourses = useMemo(() => {
    const nonRecommended = resolvedCourses.filter((c) => !c.isRecommended);
    if (filter === "all") return nonRecommended;
    return nonRecommended.filter((c) => c.planType === filter);
  }, [resolvedCourses, filter]);

  const handleOpenCourse = (course: ExploreCourseItem) => {
    setFeedback(null);
    setSelectedCourseId(course.id);
  };

  const handleBuyCourse = (course: ExploreCourseItem) => {
    if (buyingCourseId) return;
    setFeedback(null);
    setBuyingCourseId(course.id);

    startTransition(async () => {
      try {
        const result = await initiateCourseCheckout(course.id);
        if (!result.ok) {
          setFeedback({ tone: "error", message: result.message });
          return;
        }

        await loadCashfreeSdk();
        if (typeof window.Cashfree !== "function") {
          setFeedback({
            tone: "error",
            message: "Cashfree Checkout SDK failed to initialize.",
          });
          return;
        }

        const cashfree = window.Cashfree({ mode: result.env });
        const modalResult = await cashfree.checkout({
          paymentSessionId: result.paymentSessionId,
          redirectTarget: "_modal",
        });

        if (modalResult?.redirect) {
          return;
        }

        if (modalResult?.error) {
          // Verify order status even after modal close in case payment succeeded just prior
          const check = await verifyCashfreeOrderStatus(result.merchantOrderId);
          if (check.ok && check.status === "paid") {
            setLocallyUnlockedSemesters((prev) =>
              Array.from(new Set([...prev, ...(check.unlockedSemesters ?? [])]))
            );
            setFeedback({
              tone: "success",
              message: check.message,
              showCoursesLink: true,
            });
            router.refresh();
            return;
          }
          setFeedback({
            tone: "error",
            message:
              modalResult.error.message ||
              "Checkout closed before payment was completed.",
          });
          return;
        }

        setFeedback({ tone: "info", message: "Confirming payment with Cashfree..." });
        const verification = await verifyCashfreeOrderStatus(
          result.merchantOrderId
        );

        if (!verification.ok) {
          setFeedback({ tone: "error", message: verification.message });
        } else if (verification.status === "paid") {
          if (verification.unlockedSemesters?.length) {
            setLocallyUnlockedSemesters((prev) =>
              Array.from(
                new Set([...prev, ...(verification.unlockedSemesters ?? [])])
              )
            );
          }
          setFeedback({
            tone: "success",
            message: verification.message,
            showCoursesLink: true,
          });
          router.refresh();
        } else if (verification.status === "pending") {
          setFeedback({ tone: "info", message: verification.message });
        } else {
          setFeedback({ tone: "error", message: verification.message });
        }
      } catch (err) {
        setFeedback({
          tone: "error",
          message:
            err instanceof Error
              ? err.message
              : "Could not open Cashfree checkout. Please try again.",
        });
      } finally {
        setBuyingCourseId(null);
      }
    });
  };

  // Group subjects inside drawer by semester
  const drawerSubjectsBySemester = useMemo(() => {
    if (!selectedCourse) return [];
    const grouped = new Map<number, ExploreCourseItem["subjects"]>();
    for (const subj of selectedCourse.subjects) {
      const list = grouped.get(subj.semesterNumber) ?? [];
      list.push(subj);
      grouped.set(subj.semesterNumber, list);
    }
    return Array.from(grouped.entries()).sort((a, b) => a[0] - b[0]);
  }, [selectedCourse]);

  return (
    <div className="flex-1 flex flex-col">
      {/* STICKY HEADER — pins at top once greeting scrolls away (Desktop & Phone) */}
      <div className="sticky top-0 z-20 -mx-4 sm:-mx-5 lg:-mx-7 px-4 sm:px-5 lg:px-7 pt-0.5 pb-2.5 sm:pb-3 bg-[#F8FAFC] dark:bg-[#11151C] lg:pr-[168px]">
        <h2 className="text-[24px] font-extrabold tracking-[-0.025em] text-[#171B2A] dark:text-slate-100 leading-tight">
          Explore Courses
        </h2>
        <p className="hidden sm:block mt-0.5 text-[12.5px] text-[#64748B] dark:text-slate-400">
          Purchase a semester or full-year batch to unlock Video Lectures, Teacher PPTs &amp; Short Notes
        </p>
      </div>

      {/* COURSE CARDS CONTENT */}
      <div className="relative z-0 flex-1 pt-3 sm:pt-4 pb-4 sm:pb-6 space-y-7 sm:space-y-8">
        {/* Inline purchase confirmation / error banner when triggered directly from a card */}
        {feedback && !selectedCourse && (
          <div
            className={`flex flex-wrap items-center justify-between gap-3 rounded-[14px] border px-4 py-3 text-xs font-medium ${
              feedback.tone === "success"
                ? "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200"
                : feedback.tone === "info"
                  ? "border-indigo-200 bg-indigo-50 text-indigo-900 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-200"
                  : "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"
            }`}
          >
            <span>{feedback.message}</span>
            {feedback.showCoursesLink && (
              <Link
                href="/app/dashboard?tab=courses"
                className="inline-flex items-center gap-1 rounded-full bg-emerald-600 hover:bg-emerald-700 px-3 py-1 text-[11px] font-bold text-white transition-colors shrink-0"
              >
                <span>Go to My Courses</span>
                <ArrowRight className="h-3 w-3" />
              </Link>
            )}
          </div>
        )}

        {/* 1. Recommended for Student's Current Semester & Year (Same Size, Center-Aligned) */}
        {recommendedCourses.length > 0 && (
          <section aria-label="Recommended courses">
            <div className="mb-4 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-[#EEF2FF] dark:bg-[#5B4DFF]/20 text-[#5B4DFF] dark:text-[#A5B4FC]">
                  <Sparkles className="h-3.5 w-3.5" />
                </span>
                <h3 className="text-[15.5px] sm:text-[16.5px] font-bold tracking-[-0.015em] text-[#171B2A] dark:text-slate-100">
                  Recommended for You
                </h3>
              </div>
              <span className="inline-flex items-center rounded-full bg-[#EEF2FF] dark:bg-[#5B4DFF]/15 px-2.5 py-0.5 font-mono text-[10.5px] font-semibold text-[#5B4DFF] dark:text-[#A5B4FC] tabular-nums">
                Year {academicYear} · SEM-{paddedSem}
              </span>
            </div>

            <div className="flex flex-wrap items-stretch justify-center gap-3 sm:gap-5 pb-2">
              {recommendedCourses.map((course) => (
                <CourseCard
                  key={course.id}
                  course={course}
                  isBuying={buyingCourseId === course.id}
                  className="w-[calc(50%-6px)] sm:w-[272px] lg:w-[296px]"
                  onSelect={handleOpenCourse}
                  onBuyNow={handleBuyCourse}
                />
              ))}
            </div>
          </section>
        )}

        {/* 2. Other Semester & Full-Year Courses */}
        <section aria-label="All other courses">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-slate-100 dark:bg-white/[0.07] text-[#64748B] dark:text-slate-300">
                <Layers className="h-3.5 w-3.5" />
              </span>
              <h3 className="text-[15.5px] sm:text-[16.5px] font-bold tracking-[-0.015em] text-[#171B2A] dark:text-slate-100">
                Other Semesters &amp; Full-Year Courses
              </h3>
            </div>

            {/* Filter Pills */}
            <div className="inline-flex items-center rounded-full bg-white dark:bg-[#161C26] border border-[#E2E8F0] dark:border-white/[0.08] p-1">
              {(
                [
                  { id: "all", label: "All" },
                  { id: "semester", label: "Semester" },
                  { id: "year", label: "Full Year" },
                ] as const
              ).map((tab) => {
                const active = filter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilter(tab.id)}
                    className={`relative px-3 py-1 rounded-full text-xs transition-colors cursor-pointer ${
                      active
                        ? "font-bold text-amber-900 dark:text-amber-200"
                        : "font-semibold text-[#64748B] dark:text-slate-400 hover:text-[#171B2A] dark:hover:text-slate-100"
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="explore-course-filter-pill"
                        transition={SPRING_SNAPPY}
                        className="absolute inset-0 rounded-full bg-[#FFFBEB] dark:bg-amber-500/15 border border-amber-300/90 dark:border-amber-400/45"
                      />
                    )}
                    <span className="relative z-10">{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {otherCourses.length > 0 ? (
            <div className="grid grid-cols-2 sm:flex sm:flex-wrap sm:justify-start gap-3 sm:gap-5 pb-2">
              {otherCourses.map((course) => (
                <CourseCard
                  key={course.id}
                  course={course}
                  isBuying={buyingCourseId === course.id}
                  className="w-full sm:w-[236px] lg:w-[248px]"
                  onSelect={handleOpenCourse}
                  onBuyNow={handleBuyCourse}
                />
              ))}
            </div>
          ) : (
            <div className="rounded-[18px] border border-dashed border-[#E2E8F0] dark:border-white/10 bg-white/60 dark:bg-[#161C26]/50 px-6 py-10 text-center">
              <p className="text-sm font-semibold text-[#171B2A] dark:text-slate-100">
                No additional courses match this filter
              </p>
            </div>
          )}
        </section>
      </div>

      {/* Course Detail & Checkout Modal (Shared-Element layoutId Expansion) */}
      <AnimatePresence>
        {selectedCourse && (
          <motion.div
            key="course-modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={() => setSelectedCourseId(null)}
            className="fixed inset-0 z-50 flex items-center justify-center p-3.5 sm:p-6 bg-slate-950/45 backdrop-blur-[4px]"
          >
            <motion.div
              key={`course-modal-${selectedCourse.id}`}
              layoutId={`course-card-${selectedCourse.id}`}
              transition={SPRING_MORPH}
              role="dialog"
              aria-modal="true"
              aria-label={selectedCourse.title}
              onClick={(e) => e.stopPropagation()}
              className="relative flex w-full max-w-lg sm:max-w-[580px] lg:max-w-[640px] max-h-[86dvh] sm:max-h-[88dvh] flex-col overflow-hidden rounded-[20px] sm:rounded-[24px] bg-white dark:bg-[#11151C] border border-[#E2E8F0] dark:border-white/10 shadow-[0_28px_70px_-16px_rgba(15,23,42,0.45)]"
            >
              {/* Morphing Hero Header */}
              <ModalCourseBanner
                course={selectedCourse}
                onClose={() => setSelectedCourseId(null)}
              />

              {/* Scrollable Body */}
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18, delay: 0.05 }}
                className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-6 py-3.5 sm:py-5 space-y-4 sm:space-y-5"
              >
                {selectedCourse.description && (
                  <p className="text-[12.5px] sm:text-[13.5px] leading-relaxed text-[#64748B] dark:text-slate-400">
                    {selectedCourse.description}
                  </p>
                )}

                {/* What's included */}
                {selectedCourse.features.length > 0 && (
                  <div className="rounded-[14px] sm:rounded-[16px] bg-[#F8FAFC] dark:bg-[#161C26] border border-[#E2E8F0]/80 dark:border-white/[0.07] p-3.5 sm:p-4">
                    <p className="text-[11px] sm:text-xs font-bold uppercase tracking-wider text-[#171B2A] dark:text-slate-200">
                      What You Unlock
                    </p>
                    <ul className="mt-2.5 space-y-2">
                      {selectedCourse.features.map((feat) => (
                        <li
                          key={feat}
                          className="flex items-center gap-2 text-[12.5px] sm:text-[13px] text-[#171B2A] dark:text-slate-200"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                    <p className="mt-3 pt-2.5 border-t border-[#E2E8F0]/80 dark:border-white/[0.06] text-[11px] sm:text-[11.5px] leading-relaxed text-[#64748B] dark:text-slate-400">
                      Note: Semester Notes &amp; PYQs remain 100% free in their
                      library tabs for all semesters.
                    </p>
                  </div>
                )}

                {/* Included Subjects List */}
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2.5">
                    <p className="text-[11px] sm:text-xs font-bold uppercase tracking-wider text-[#171B2A] dark:text-slate-200">
                      Included Subjects ({selectedCourse.subjects.length})
                    </p>
                    <span className="font-mono text-[10px] sm:text-[10.5px] text-[#64748B] dark:text-slate-400 shrink-0">
                      <span className="sm:hidden">Auto-added</span>
                      <span className="hidden sm:inline">
                        Auto-added to My Courses
                      </span>
                    </span>
                  </div>

                  {drawerSubjectsBySemester.length > 0 ? (
                    <div className="space-y-3">
                      {drawerSubjectsBySemester.map(([semNum, semSubjects]) => (
                        <div key={semNum} className="space-y-1.5">
                          {drawerSubjectsBySemester.length > 1 && (
                            <p className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
                              Semester {semNum}
                            </p>
                          )}
                          <div className="divide-y divide-[#E2E8F0]/70 dark:divide-white/[0.06] rounded-[13px] sm:rounded-[14px] border border-[#E2E8F0] dark:border-white/[0.08] bg-white dark:bg-[#161C26]">
                            {semSubjects.map((subj) => (
                              <div
                                key={`${semNum}-${subj.id}`}
                                className="flex items-center justify-between gap-3 px-3 py-2 sm:px-3.5 sm:py-2.5"
                              >
                                <span className="text-[12px] sm:text-[12.5px] font-semibold text-[#171B2A] dark:text-slate-100 leading-snug">
                                  {subj.name}
                                </span>
                                <span className="font-mono text-[9.5px] sm:text-[10px] font-semibold text-[#5B4DFF] dark:text-[#A5B4FC] bg-[#EEF2FF] dark:bg-[#5B4DFF]/15 px-2 py-0.5 rounded-full shrink-0 tabular-nums">
                                  {subj.code}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-[#64748B] dark:text-slate-400">
                      Subjects for this syllabus are being finalized.
                    </p>
                  )}
                </div>

                {/* Checkout status feedback */}
                {feedback && (
                  <div
                    className={`rounded-[13px] sm:rounded-[14px] border px-3.5 py-2.5 text-xs leading-relaxed ${
                      feedback.tone === "success"
                        ? "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200"
                        : feedback.tone === "info"
                          ? "border-indigo-200 bg-indigo-50 text-indigo-900 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-200"
                          : "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"
                    }`}
                  >
                    {feedback.message}
                  </div>
                )}
              </motion.div>

              {/* Sticky Checkout Footer */}
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16, delay: 0.05 }}
                className="border-t border-[#E2E8F0] dark:border-white/[0.08] bg-[#F8FAFC] dark:bg-[#0C1014] px-4 sm:px-6 py-3 sm:py-4 shrink-0"
              >
                {selectedCourse.isPurchased ? (
                  <Link
                    href="/app/dashboard?tab=courses"
                    onClick={() => setSelectedCourseId(null)}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl sm:rounded-full bg-emerald-600 hover:bg-emerald-700 active:scale-[0.99] px-4 py-2.5 sm:py-3 text-[13px] sm:text-sm font-bold text-white whitespace-nowrap transition-all"
                  >
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span className="sm:hidden">Open My Courses</span>
                    <span className="hidden sm:inline">
                      Already Purchased · Open My Courses
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0 sm:hidden" />
                  </Link>
                ) : selectedCourse.priceInr !== null ? (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-[10.5px] sm:text-[11px] font-medium text-[#64748B] dark:text-slate-400">
                          Total ({selectedCourse.validityMonths} months access)
                        </p>
                        <div className="flex items-baseline gap-2">
                          <span className="font-mono text-lg sm:text-xl font-extrabold text-[#171B2A] dark:text-slate-100 tabular-nums">
                            {formatInr(selectedCourse.priceInr)}
                          </span>
                          {selectedCourse.originalPriceInr &&
                            selectedCourse.originalPriceInr >
                              selectedCourse.priceInr && (
                              <span className="font-mono text-xs text-slate-400 line-through tabular-nums">
                                {formatInr(selectedCourse.originalPriceInr)}
                              </span>
                            )}
                        </div>
                      </div>
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 shrink-0">
                        <ShieldCheck className="h-3.5 w-3.5" />
                        <span>Instant Unlock</span>
                      </span>
                    </div>

                    <button
                      type="button"
                      disabled={isPending || buyingCourseId !== null}
                      onClick={() => handleBuyCourse(selectedCourse)}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-xl sm:rounded-full bg-[#5B4DFF] hover:bg-[#4636E3] active:scale-[0.99] disabled:opacity-60 px-4 py-2.5 sm:py-3 text-[13px] sm:text-sm font-bold text-white whitespace-nowrap shadow-[0_6px_18px_-4px_rgba(91,77,255,0.55)] transition-all cursor-pointer"
                    >
                      <span>
                        {isPending || buyingCourseId === selectedCourse.id
                          ? "Unlocking Course..."
                          : `Buy Now · ${formatInr(selectedCourse.priceInr)}`}
                      </span>
                      <ArrowRight className="h-4 w-4 shrink-0" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl sm:rounded-full bg-slate-200 dark:bg-white/10 px-4 py-2.5 sm:py-3 text-[13px] sm:text-sm font-bold text-slate-500 dark:text-slate-400 whitespace-nowrap cursor-not-allowed"
                  >
                    <Lock className="h-4 w-4 shrink-0" />
                    <span>Coming Soon</span>
                  </button>
                )}
              </motion.div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
