"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { ArrowUpRight, Plus } from "lucide-react";
import { PLATFORM_INFO } from "@/lib/legal/navigation";

const SPRING = { type: "spring" as const, stiffness: 320, damping: 28 };

type FaqCategory = "all" | "platform" | "batches" | "policies";

interface FaqItem {
  id: string;
  number: string;
  category: Exclude<FaqCategory, "all">;
  question: string;
  answer: ReactNode;
}

const BATCH_PRICING_ROWS: ReadonlyArray<{
  year: string;
  semesters: string;
  singleSem: string | null;
  combinedYear: string | null;
}> = [
  {year: "1st Year", semesters: "SEM-01 / SEM-02", singleSem: "₹599", combinedYear: "₹999"},
  { year: "2nd Year", semesters: "SEM-03 / SEM-04", singleSem: null, combinedYear: null },
  { year: "3rd Year", semesters: "SEM-05 / SEM-06", singleSem: null, combinedYear: null },
  { year: "4th Year", semesters: "SEM-07 / SEM-08", singleSem: null, combinedYear: null },
];

const FAQ_ITEMS: FaqItem[] = [
  {
    id: "what-is-qoncepto",
    number: "01",
    category: "platform",
    question: "What is Qoncepto?",
    answer: (
      <div className="space-y-3 text-[15px] leading-[1.7] text-[#64748B]">
        <p>
          <strong className="font-semibold text-[#171B2A]">Qoncepto</strong> is
          an independent academic workspace engineered specifically for B.Tech
          and engineering students. Instead of scattered Drive folders and
          mismatched playlists, Qoncepto organizes your entire semester around
          official university subject codes (aligned with MAKAUT &amp; AICTE
          frameworks).
        </p>
        <p>
          Inside a single, distraction-free dashboard, you get syllabus-mapped
          chapter notes, verified step-by-step mathematical derivations, focused
          video lectures, and past-paper exam insights—built for calm,
          structured preparation.
        </p>
      </div>
    ),
  },
  {
    id: "why-choose-qoncepto",
    number: "02",
    category: "platform",
    question: "Why choose Qoncepto?",
    answer: (
      <div className="space-y-3.5 text-[15px] leading-[1.7] text-[#64748B]">
        <p>
          Most students lose crucial days before exams hunting for legible
          notes, verifying whether a YouTube video even matches their syllabus,
          or guessing which derivations carry 15 marks. Qoncepto eliminates that
          friction:
        </p>
        <ul className="space-y-2 pt-1">
          {[
            {
              title: "Exact syllabus alignment:",
              text: "Every unit and topic maps 1:1 to official subject codes—zero obsolete chapters.",
            },
            {
              title: "Clean, readable derivations:",
              text: "Typeset equations and full step-by-step proofs instead of blurry phone scans.",
            },
            {
              title: "Built for deep focus:",
              text: "Chapter-isolated video lectures with floating Picture-in-Picture so you can watch while reading notes.",
            },
          ].map((point) => (
            <li key={point.title} className="flex items-start gap-2.5">
              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#5B4DFF]" />
              <span>
                <strong className="font-semibold text-[#171B2A]">
                  {point.title}
                </strong>{" "}
                {point.text}
              </span>
            </li>
          ))}
        </ul>
      </div>
    ),
  },
  {
    id: "what-qoncepto-provides",
    number: "03",
    category: "platform",
    question: "What does Qoncepto provide?",
    answer: (
      <div className="space-y-4 text-[15px] leading-[1.7] text-[#64748B]">
        <p>
          Each enrolled batch unlocks a complete, structured workspace tailored
          to your semester subjects:
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {[
            {
              label: "Chapter-Wise Study Notes",
              detail: "Structured derivations, schematics, and formula summaries.",
            },
            {
              label: "Topic-Wise Video Lectures",
              detail: "Protected HD player with speed controls, ±5s skip & PiP.",
            },
            {
              label: "PYQ & Exam Weightage",
              detail: "High-frequency past university questions tagged by unit.",
            },
            {
              label: "Official Syllabus Blueprints",
              detail: "Subject-code navigation with clean unit progress tracking.",
            },
          ].map((item) => (
            <div
              key={item.label}
              className="rounded-[14px] bg-[#FAF8FF] border border-[#E2E8F0] px-4 py-3"
            >
              <p className="text-[13.5px] font-semibold text-[#171B2A]">
                {item.label}
              </p>
              <p className="mt-0.5 text-[13px] leading-[1.5] text-[#64748B]">
                {item.detail}
              </p>
            </div>
          ))}
        </div>
      </div>
    ),
  },
  {
    id: "batch-prices",
    number: "04",
    category: "batches",
    question: "What are the batch prices?",
    answer: (
      <div className="space-y-4 text-[15px] leading-[1.7] text-[#64748B]">
        <p>
          Batches are priced transparently by academic year—choose either a
          single semester or save significantly with a combined full-year batch:
        </p>

        {/* Clean Tabular Fee Schedule (Phone-adapted rows + Desktop 3-col table) */}
        <div className="overflow-hidden rounded-[16px] border border-[#E2E8F0] bg-[#FAF8FF]">
          <div className="hidden sm:grid grid-cols-3 gap-2 border-b border-[#E2E8F0] bg-[#F8FAFC] px-4 py-2.5 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[#64748B]">
            <span>Academic Year</span>
            <span className="text-right">Per Semester</span>
            <span className="text-right text-[#5B4DFF]">Combined Year</span>
          </div>

          <div className="divide-y divide-[#E2E8F0]/80 bg-white">
            {BATCH_PRICING_ROWS.map((row) => (
              <div
                key={row.year}
                className="px-3.5 py-3 sm:px-4 sm:grid sm:grid-cols-3 sm:items-center sm:gap-2"
              >
                {/* Mobile layout (< sm) */}
                <div className="flex items-center justify-between gap-2 sm:block">
                  <div>
                    <p className="text-[13.5px] font-semibold text-[#171B2A]">
                      {row.year}
                    </p>
                    <p className="font-mono text-[10.5px] sm:text-[11px] font-medium text-[#64748B] tabular-nums">
                      {row.semesters}
                    </p>
                  </div>

                  {row.singleSem && row.combinedYear ? (
                    <div className="sm:hidden flex items-center gap-2 font-mono tabular-nums">
                      <span className="text-[12.5px] font-semibold text-[#171B2A]">
                        {row.singleSem}/sem
                      </span>
                      <span className="rounded-full bg-[#EEF2FF] px-2.5 py-0.5 text-[12.5px] font-semibold text-[#5B4DFF]">
                        {row.combinedYear}/yr
                      </span>
                    </div>
                  ) : (
                    <span className="sm:hidden font-mono text-[11.5px] font-medium text-[#94A3B8]">
                      Coming soon
                    </span>
                  )}
                </div>

                {/* Desktop columns (>= sm) */}
                {row.singleSem && row.combinedYear ? (
                  <>
                    <div className="hidden sm:block text-right font-mono text-[14.5px] font-semibold text-[#171B2A] tabular-nums">
                      {row.singleSem}
                    </div>

                    <div className="hidden sm:block text-right">
                      <span className="inline-flex items-center rounded-full bg-[#EEF2FF] px-3 py-1 font-mono text-[14px] font-semibold text-[#5B4DFF] tabular-nums">
                        {row.combinedYear}
                      </span>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="hidden sm:block text-right text-[13px] font-medium text-[#94A3B8]">
                      Coming soon
                    </div>
                    <div className="hidden sm:block text-right">
                      <span className="inline-flex items-center rounded-full bg-[#F8FAFC] border border-[#E2E8F0] px-3 py-1 text-[12.5px] font-medium text-[#94A3B8]">
                        Coming soon
                      </span>
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
        </div>

        <p className="text-[13px] text-[#64748B]">
          All batches unlock instant digital access with zero shipping or hidden
          charges.
        </p>
      </div>
    ),
  },
  {
    id: "downloadable-assets",
    number: "05",
    category: "policies",
    question: "Are notes and lectures downloadable?",
    answer: (
      <div className="space-y-3 text-[15px] leading-[1.7] text-[#64748B]">
        <p>
          <strong className="font-semibold text-[#171B2A]">No.</strong> All
          study notes, derivations, and video lectures are proprietary academic
          assets of Qoncepto. To keep delivering high-quality, productive
          resources and to protect our educators’ work against unauthorized
          redistribution, Qoncepto does not allow downloading notes or lectures
          for strict privacy and security reasons.
        </p>
        <p className="text-[13.5px]">
          Everything stays fast, legible, and securely accessible inside your
          authenticated workspace on laptop and mobile. Learn more in our{" "}
          <Link
            href="/copyright-policy"
            className="font-semibold text-[#5B4DFF] hover:underline underline-offset-4"
          >
            Copyright &amp; IP Policy
          </Link>{" "}
          and{" "}
          <Link
            href="/fair-usage"
            className="font-semibold text-[#5B4DFF] hover:underline underline-offset-4"
          >
            Fair Usage Policy
          </Link>
          .
        </p>
      </div>
    ),
  },
  {
    id: "refund-policy",
    number: "06",
    category: "policies",
    question: "Can I get a refund if I purchased by mistake?",
    answer: (
      <div className="space-y-3.5 text-[15px] leading-[1.7] text-[#64748B]">
        <p>
          <strong className="font-semibold text-[#171B2A]">
            Unfortunately, no.
          </strong>{" "}
          Because Qoncepto provisions digital study materials instantly upon
          payment confirmation, we follow a strict{" "}
          <strong className="font-semibold text-[#171B2A]">
            No-Refund &amp; No-Cancellation Policy
          </strong>{" "}
          once a batch is activated—no monetary refunds are issued to UPI,
          cards, wallets, or bank accounts.
        </p>

        <div className="rounded-[14px] bg-[#FAF8FF] border border-[#E2E8F0] p-4 space-y-2 text-[13.5px] leading-[1.6]">
          <p className="font-semibold text-[#171B2A]">
            Accidental Wrong-Batch Replacement
          </p>
          <p>
            If you inadvertently enrolled in the wrong semester or branch batch,
            our team can offer a{" "}
            <strong className="font-semibold text-[#171B2A]">
              one-time batch replacement
            </strong>{" "}
            to your intended batch (of equal value, or higher value upon paying
            the price difference), strictly provided you have{" "}
            <strong className="font-semibold text-[#171B2A]">
              not consumed any notes, lectures, or tests
            </strong>{" "}
            from the wrongly purchased batch—verified through our activity audit
            logs.
          </p>
          <p className="text-[#64748B]">
            Note: If a bank/UPI debit fails or times out and{" "}
            <em>no batch is activated</em>, the payment gateway automatically
            reverses the amount within{" "}
            <span className="font-mono font-semibold text-[#171B2A] tabular-nums">
              5–7 business days
            </span>
            .
          </p>
        </div>

        <p className="text-[13.5px]">
          Read the full guidelines in our{" "}
          <Link
            href="/refund-policy"
            className="font-semibold text-[#5B4DFF] hover:underline underline-offset-4"
          >
            Refund &amp; Cancellation Policy
          </Link>
          .
        </p>
      </div>
    ),
  },
  {
    id: "batch-duration",
    number: "07",
    category: "batches",
    question: "What will be the duration of each batch?",
    answer: (
      <div className="space-y-3.5 text-[15px] leading-[1.7] text-[#64748B]">
        <p>
          Batch access activates immediately after payment confirmation and
          stays unlocked throughout your full exam cycle:
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="rounded-[14px] bg-[#FAF8FF] border border-[#E2E8F0] px-4 py-3.5">
            <span className="font-mono text-[11px] font-semibold text-[#5B4DFF] bg-[#EEF2FF] px-2.5 py-0.5 rounded-full tabular-nums">
              ~6 MONTHS
            </span>
            <p className="mt-2 text-[14px] font-semibold text-[#171B2A]">
              Single Semester Batch
            </p>
            <p className="mt-1 text-[13px] leading-[1.55] text-[#64748B]">
              Valid for the entire duration of that semester until your official
              university end-semester examinations conclude.
            </p>
          </div>

          <div className="rounded-[14px] bg-[#FAF8FF] border border-[#E2E8F0] px-4 py-3.5">
            <span className="font-mono text-[11px] font-semibold text-[#1A2E05] bg-[#D9F99D] px-2.5 py-0.5 rounded-full tabular-nums">
              ~12 MONTHS
            </span>
            <p className="mt-2 text-[14px] font-semibold text-[#171B2A]">
              Combined Year Batch
            </p>
            <p className="mt-1 text-[13px] leading-[1.55] text-[#64748B]">
              Valid across both Odd &amp; Even semesters for the full academic
              year until your even-semester finals finish.
            </p>
          </div>
        </div>

        <p className="text-[13.5px]">
          See{" "}
          <Link
            href="/shipping-delivery"
            className="font-semibold text-[#5B4DFF] hover:underline underline-offset-4"
          >
            Shipping &amp; Delivery Policy
          </Link>{" "}
          for digital activation timelines.
        </p>
      </div>
    ),
  },
];

const CATEGORY_TABS: ReadonlyArray<{ id: FaqCategory; label: string }> = [
  { id: "all", label: "All (7)" },
  { id: "platform", label: "Platform" },
  { id: "batches", label: "Batches & Fees" },
  { id: "policies", label: "Policies" },
];

export function FaqSection() {
  const [category, setCategory] = useState<FaqCategory>("all");
  const [openId, setOpenId] = useState<string | null>("batch-prices");

  const visibleItems =
    category === "all"
      ? FAQ_ITEMS
      : FAQ_ITEMS.filter((item) => item.category === category);

  const handleSelectCategory = (next: FaqCategory) => {
    setCategory(next);
    const nextList =
      next === "all"
        ? FAQ_ITEMS
        : FAQ_ITEMS.filter((item) => item.category === next);
    if (openId && !nextList.some((i) => i.id === openId)) {
      setOpenId(nextList[0]?.id ?? null);
    }
  };

  return (
    <section id="faq" className="py-14 lg:py-24">
      <div className="max-w-7xl mx-auto px-5 sm:px-6 md:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-12 items-start">
          {/* ===================================================== */}
          {/* LEFT COLUMN (4 cols): Sticky Editorial Intro + Filter */}
          {/* ===================================================== */}
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={SPRING}
            className="lg:col-span-4 lg:sticky lg:top-28"
          >
            <p className="lg:hidden font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-[#5B4DFF]">
              FREQUENT QUESTIONS
            </p>
            <span className="hidden lg:inline-flex items-center gap-1.5 rounded-full bg-[#EEF2FF] px-3 py-1 font-mono text-[11px] font-semibold text-[#5B4DFF]">
              FREQUENT QUESTIONS
            </span>

            <h2 className="mt-2 lg:mt-3 text-[28px] sm:text-[34px] lg:text-[38px] font-bold tracking-[-0.02em] leading-[1.15] text-[#171B2A]">
              Straight answers, zero fine-print traps.
            </h2>

            <p className="mt-2.5 lg:mt-3.5 text-[14.5px] lg:text-[15.5px] leading-[1.6] text-[#64748B]">
              Everything students ask before enrolling—batch fees, access
              duration, security rules, and refund terms.
            </p>

            {/* Category Filter Pills (single scrollable row on mobile, wrapped on desktop) */}
            <div
              role="tablist"
              aria-label="Filter FAQ topics"
              className="mt-5 lg:mt-6 flex flex-nowrap overflow-x-auto no-scrollbar -mx-5 px-5 lg:mx-0 lg:px-0 lg:flex-wrap gap-1.5"
            >
              {CATEGORY_TABS.map((tab) => {
                const active = category === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => handleSelectCategory(tab.id)}
                    className={`relative shrink-0 px-3.5 py-1.5 rounded-full text-[12.5px] font-semibold transition-colors cursor-pointer ${
                      active
                        ? "text-white"
                        : "bg-white border border-[#E2E8F0] text-[#64748B] hover:text-[#171B2A] hover:border-[#CBD5E1]"
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="faq-category-pill"
                        transition={SPRING}
                        className="absolute inset-0 rounded-full bg-[#171B2A]"
                      />
                    )}
                    <span className="relative z-10">{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Quiet Support Callout (Desktop Left Column) */}
            <div className="hidden lg:block mt-8 rounded-[20px] bg-white border border-[#E2E8F0] p-5 shadow-[0_4px_20px_-6px_rgba(15,23,42,0.05)]">
              <p className="text-[14px] font-semibold text-[#171B2A]">
                Still have a specific question?
              </p>
              <p className="mt-1 text-[13px] leading-[1.55] text-[#64748B]">
                Reach our student support desk directly—average response within{" "}
                <span className="font-mono font-medium text-[#171B2A]">
                  2–6 hrs
                </span>
                .
              </p>
              <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#E2E8F0]">
                <span className="font-mono text-[11.5px] font-medium text-[#64748B]">
                  {PLATFORM_INFO.emails.support}
                </span>
                <Link
                  href="/contact"
                  className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-[#5B4DFF] hover:text-[#4636E3] transition-colors"
                >
                  <span>Contact Us</span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          </motion.div>

          {/* ===================================================== */}
          {/* RIGHT COLUMN (8 cols): Clean Hairline-Divided FAQ     */}
          {/* ===================================================== */}
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.15 }}
            transition={{ ...SPRING, delay: 0.06 }}
            className="lg:col-span-8 rounded-[20px] lg:rounded-[24px] bg-white border border-[#E2E8F0] shadow-[0_4px_24px_-4px_rgba(15,23,42,0.06)] divide-y divide-[#E2E8F0] overflow-hidden"
          >
            {visibleItems.map((item) => {
              const isOpen = openId === item.id;
              return (
                <div
                  key={item.id}
                  className={`transition-colors duration-200 ${
                    isOpen ? "bg-[#FAF8FF]/55" : "bg-white hover:bg-[#FAF8FF]/35"
                  }`}
                >
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={`faq-panel-${item.id}`}
                    onClick={() => setOpenId(isOpen ? null : item.id)}
                    className="w-full px-4 py-4 sm:px-8 sm:py-6 flex items-center justify-between gap-3 sm:gap-4 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#5B4DFF]/40"
                  >
                    <div className="flex items-baseline gap-3 sm:gap-4 min-w-0">
                      <span
                        className={`font-mono text-[11.5px] sm:text-[12px] font-semibold tabular-nums shrink-0 transition-colors ${
                          isOpen ? "text-[#5B4DFF]" : "text-[#94A3B8]"
                        }`}
                      >
                        {item.number}
                      </span>
                      <span className="text-[15px] sm:text-[17.5px] font-semibold tracking-[-0.015em] text-[#171B2A] leading-snug">
                        {item.question}
                      </span>
                    </div>

                    <motion.span
                      animate={{ rotate: isOpen ? 45 : 0 }}
                      transition={SPRING}
                      className={`flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-full border transition-colors ${
                        isOpen
                          ? "bg-[#5B4DFF] border-[#5B4DFF] text-white"
                          : "bg-[#F8FAFC] border-[#E2E8F0] text-[#171B2A]"
                      }`}
                    >
                      <Plus className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                    </motion.span>
                  </button>

                  <AnimatePresence initial={false}>
                    {isOpen && (
                      <motion.div
                        id={`faq-panel-${item.id}`}
                        role="region"
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: "auto", opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{
                          height: { duration: 0.24, ease: [0.22, 1, 0.36, 1] },
                          opacity: { duration: 0.18 },
                        }}
                        className="overflow-hidden"
                      >
                        <div className="px-4 pb-5 sm:px-8 sm:pb-7 sm:pl-[68px]">
                          {item.answer}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </motion.div>

          {/* Compact Support Strip Below Questions on Mobile */}
          <div className="lg:hidden rounded-[18px] bg-white border border-[#E2E8F0] px-4 py-3.5 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[13.5px] font-semibold text-[#171B2A]">
                Still have a question?
              </p>
              <p className="font-mono text-[11px] text-[#64748B] truncate">
                {PLATFORM_INFO.emails.support} · 2–6 hrs
              </p>
            </div>
            <Link
              href="/contact"
              className="shrink-0 inline-flex items-center gap-1 rounded-full bg-[#EEF2FF] px-3.5 py-1.5 text-[12px] font-semibold text-[#5B4DFF]"
            >
              <span>Contact</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
