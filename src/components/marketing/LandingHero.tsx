"use client";

import Link from "next/link";
import { motion, useReducedMotion } from "motion/react";
import { Icon } from "@iconify/react";
import { ArrowRight, Sparkles } from "lucide-react";

const SPRING = { type: "spring" as const, stiffness: 300, damping: 25 };

export function LandingHero() {
  const prefersReducedMotion = useReducedMotion();
  const reduced = Boolean(prefersReducedMotion);

  return (
    <section className="relative overflow-x-clip pt-8 pb-14 sm:pt-14 sm:pb-20 lg:pt-16 lg:pb-28">
      {/* Subtle Light-First Atmospheric Canvas Wash */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 w-[920px] h-[420px] rounded-full bg-[#E0E7FF]/45 blur-3xl -z-10"
      />

      <div className="max-w-7xl mx-auto px-5 sm:px-6 md:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          {/* ===================================================== */}
          {/* LEFT COLUMN (6 cols): Editorial Headline + Pill CTAs  */}
          {/* ===================================================== */}
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={SPRING}
            className="lg:col-span-6 flex flex-col items-start"
          >
            {/* Soft Indigo Pill Badge (Desktop Only) */}
            <div className="hidden lg:inline-flex items-center gap-2 rounded-full bg-[#EEF2FF] border border-[#E0E7FF] px-3.5 py-1.5 mb-7">
              <span className="h-2 w-2 rounded-full bg-[#5B4DFF]" />
              <span className="font-mono text-[11.5px] font-semibold tracking-tight text-[#5B4DFF] tabular-nums">
                MAKAUT · AICTE NEW SYLLABUS
              </span>
            </div>

            {/* Bold Plus Jakarta Sans Hero Headline */}
            <h1 className="text-[38px] sm:text-[54px] lg:text-[62px] font-extrabold tracking-[-0.03em] leading-[1.06] text-[#171B2A]">
              Semester prep,
              <br />
              built like your{" "}
              <span className="relative inline-block">
                <span
                  aria-hidden="true"
                  className="absolute -inset-x-2 bottom-1 h-[0.42em] -rotate-1 rounded-full bg-[#D9F99D] -z-10"
                />
                syllabus.
              </span>
            </h1>

            {/* Concise MAKAUT Value Prop */}
            <p className="mt-4 sm:mt-6 text-[14.5px] sm:text-[16px] font-normal leading-[1.6] sm:leading-[1.65] text-[#64748B] max-w-[500px]">
              Stop hunting through broken Drive links and mismatched playlists.
              Qoncepto organizes official subject blueprints, chapter-wise
              derivations, and focused video lectures into one calm workspace.
            </p>

            {/* Colorized Animated Education SVG (Phone Only) */}
            <div className="lg:hidden w-full flex justify-center my-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/education.svg"
                alt="Student learning from an online professor lecture at a desk with laptop and textbooks"
                width={310}
                height={310}
                decoding="async"
                fetchPriority="high"
                className="w-full max-w-[300px] h-auto select-none pointer-events-none"
              />
            </div>

            {/* Side-by-Side 2-Button CTA Row on Mobile, Crisp Pill Row on Desktop */}
            <div className="mt-3 sm:mt-8 w-full sm:w-auto grid grid-cols-2 gap-2.5 sm:flex sm:flex-wrap sm:items-center sm:gap-4">
              <motion.div
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.98 }}
                transition={SPRING}
                className="min-w-0"
              >
                <Link
                  href="/sign-up"
                  className="group w-full sm:w-auto inline-flex items-center justify-center sm:justify-start gap-2 sm:gap-3.5 pl-4 sm:pl-6 pr-1.5 sm:pr-2 py-1.5 sm:py-2 rounded-full bg-[#5B4DFF] hover:bg-[#4636E3] text-white text-[13.5px] sm:text-[15px] font-semibold shadow-[0_12px_28px_-8px_rgba(91,77,255,0.48)] transition-colors whitespace-nowrap"
                >
                  <span className="sm:hidden">Start Free</span>
                  <span className="hidden sm:inline">Start Learning Free</span>
                  <span className="flex h-7 w-7 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-full bg-white text-[#5B4DFF] transition-transform duration-200 group-hover:translate-x-0.5">
                    <ArrowRight className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                  </span>
                </Link>
              </motion.div>

              <Link
                href="/sign-in"
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 sm:px-5 py-2.5 sm:py-3 rounded-full bg-white border border-[#E2E8F0] hover:border-[#5B4DFF]/40 text-[13.5px] sm:text-[14px] font-semibold text-[#171B2A] shadow-[0_4px_18px_-6px_rgba(15,23,42,0.06)] transition-colors whitespace-nowrap"
              >
                <span className="sm:hidden">My Workspace</span>
                <span className="hidden sm:inline">Open My Workspace</span>
              </Link>
            </div>

            {/* Minimal Technical Metadata Strip */}
            <div className="mt-8 sm:mt-10 pt-5 sm:pt-6 border-t border-[#E2E8F0] w-full max-w-[500px] grid grid-cols-3 gap-3 sm:flex sm:flex-wrap sm:items-center sm:gap-x-7 sm:gap-y-3">
              <div>
                <p className="font-mono text-[13.5px] sm:text-[15px] font-semibold text-[#171B2A] tabular-nums">
                  SEM-01 → 08
                </p>
                <p className="text-[11.5px] sm:text-[12.5px] text-[#64748B]">
                  Full B.Tech track
                </p>
              </div>
              <span
                aria-hidden="true"
                className="hidden sm:block h-7 w-px bg-[#E2E8F0]"
              />
              <div>
                <p className="font-mono text-[13.5px] sm:text-[15px] font-semibold text-[#171B2A] tabular-nums">
                  100% Mapped
                </p>
                <p className="text-[11.5px] sm:text-[12.5px] text-[#64748B]">
                  Official codes
                </p>
              </div>
              <span
                aria-hidden="true"
                className="hidden sm:block h-7 w-px bg-[#E2E8F0]"
              />
              <div>
                <p className="font-mono text-[13.5px] sm:text-[15px] font-semibold text-[#171B2A] tabular-nums">
                  10-Yr PYQs
                </p>
                <p className="text-[11.5px] sm:text-[12.5px] text-[#64748B]">
                  Weightage tagged
                </p>
              </div>
            </div>
          </motion.div>

          {/* ===================================================== */}
          {/* RIGHT COLUMN (6 cols, Desktop): Colorized Education   */}
          {/* Animated SVG Illustration                             */}
          {/* ===================================================== */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...SPRING, delay: 0.08 }}
            className="hidden lg:flex lg:col-span-6 relative items-center justify-center py-4 px-2"
          >
            {/* Tilted Floating Badge — Top Right (Lime) */}
            <motion.div
              initial={{ opacity: 0, scale: 0.9, rotate: 6 }}
              animate={
                reduced
                  ? { opacity: 1, scale: 1, rotate: 2.5 }
                  : { opacity: 1, scale: 1, rotate: 2.5, y: [0, -5, 0] }
              }
              whileHover={{ rotate: 0, scale: 1.03 }}
              transition={{
                opacity: { duration: 0.35, delay: 0.2 },
                scale: { ...SPRING, delay: 0.2 },
                rotate: SPRING,
                y: { duration: 4.8, repeat: Infinity, ease: "easeInOut" },
              }}
              className="inline-flex items-center gap-1.5 absolute top-2 right-2 z-20 rounded-full bg-[#D9F99D] text-[#1A2E05] border border-[#1A2E05]/10 px-4 py-1.5 text-[12px] font-semibold shadow-[0_10px_24px_-8px_rgba(26,46,5,0.18)]"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Final Destination of all semesters</span>
            </motion.div>

            {/* Colorized Animated Education SVG */}
            <div className="relative z-10 w-full max-w-[530px]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/education.svg"
                alt="Student learning from an online professor lecture at a desk with laptop and textbooks"
                width={530}
                height={530}
                decoding="async"
                fetchPriority="high"
                className="w-full h-auto select-none pointer-events-none"
              />
            </div>

            {/* Tilted Floating Student Rating Pill — Bottom Left (Pink) */}
            <motion.div
              initial={{ opacity: 0, scale: 0.9, rotate: -6 }}
              animate={
                reduced
                  ? { opacity: 1, scale: 1, rotate: -2.5 }
                  : { opacity: 1, scale: 1, rotate: -2.5, y: [0, 5, 0] }
              }
              whileHover={{ rotate: 0, scale: 1.03 }}
              transition={{
                opacity: { duration: 0.35, delay: 0.26 },
                scale: { ...SPRING, delay: 0.26 },
                rotate: SPRING,
                y: { duration: 5.4, repeat: Infinity, ease: "easeInOut" },
              }}
              className="inline-flex items-center gap-2 absolute bottom-2 left-2 z-20 rounded-full bg-[#FBCFE8] text-[#500724] border border-[#500724]/10 px-4 py-2 text-[12px] font-semibold shadow-[0_10px_24px_-8px_rgba(80,7,36,0.18)]"
            >
              <Icon
                icon="solar:star-bold-duotone"
                className="h-4 w-4 text-[#500724]"
              />
              <span>4.9/5 · “Cleared BS-PH101 in 6 nights”</span>
            </motion.div>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
