"use client";

import { motion } from "motion/react";
import { Icon } from "@iconify/react";
import { Clock } from "lucide-react";

const SPRING = { type: "spring" as const, stiffness: 300, damping: 25 };

const LEADERBOARD_PREVIEW = [
  { rank: "#01", name: "Ananya R.", score: "68 / 70" },
  { rank: "#02", name: "Rohan S.", score: "65 / 70" },
  { rank: "#03", name: "Subham D.", score: "63 / 70" },
] as const;

export function MarathonTicketSection() {
  return (
    <section id="proctored-mock" className="py-10 lg:py-16">
      <div className="max-w-7xl mx-auto px-5 sm:px-6 md:px-8">
        {/* ========================================================= */}
        {/* MOBILE VERTICAL PERFORATED EXAM ADMIT PASS (< 1024px)     */}
        {/* ========================================================= */}
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={SPRING}
          className="lg:hidden relative rounded-[22px] bg-white border border-[#E2E8F0] shadow-[0_8px_28px_-10px_rgba(15,23,42,0.08)] overflow-hidden"
        >
          {/* Top Exam Pass Header */}
          <div className="p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2 font-mono text-[10.5px] font-semibold uppercase tracking-[0.12em]">
              <span className="text-[#5B4DFF]">Proctored Mock Tests</span>
              <span className="text-[#64748B]">All Subjects</span>
            </div>

            <h2 className="mt-2.5 text-[24px] sm:text-[28px] font-bold tracking-[-0.02em] leading-[1.18] text-[#171B2A]">
              Exam-Hall Proctored Mocks — Graded by Real Professors
            </h2>
            <p className="mt-2 text-[14px] leading-[1.6] text-[#64748B]">
              Strict semester rules, professor-checked answer scripts, and a
              live rank board for every batch.
            </p>

            <div className="mt-4 space-y-2 text-[13px] font-medium text-[#171B2A]">
              <div className="flex items-center gap-2.5">
                <Icon
                  icon="solar:shield-check-bold-duotone"
                  className="h-4.5 w-4.5 shrink-0 text-[#5B4DFF]"
                />
                <span>Strict Proctor Mode</span>
              </div>
              <div className="flex items-center gap-2.5">
                <Icon
                  icon="solar:diploma-verified-bold-duotone"
                  className="h-4.5 w-4.5 shrink-0 text-[#10B981]"
                />
                <span>Evaluated by Real Professors</span>
              </div>
              <div className="flex items-center gap-2.5">
                <Icon
                  icon="solar:cup-star-bold-duotone"
                  className="h-4.5 w-4.5 shrink-0 text-[#F59E0B]"
                />
                <span>Live In-App Batch Leaderboard</span>
              </div>
            </div>
          </div>

          {/* Perforated Horizontal Tear Line with Side Ticket Notches */}
          <div className="relative flex items-center" aria-hidden="true">
            <span className="absolute -left-3 h-6 w-6 rounded-full bg-[#FAF8FF] border border-[#E2E8F0]" />
            <div className="w-full border-t border-dashed border-[#CBD5E1]" />
            <span className="absolute -right-3 h-6 w-6 rounded-full bg-[#FAF8FF] border border-[#E2E8F0]" />
          </div>

          {/* Bottom Admit Stub: Leaderboard + Coming Soon */}
          <div className="bg-[#FAF8FF]/80 p-5 sm:p-6 space-y-4">
            <div className="rounded-[15px] bg-white border border-[#E2E8F0] p-3.5 space-y-1.5">
              <div className="flex items-center justify-between pb-1">
                <span className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-[#64748B]">
                  Batch Leaderboard
                </span>
                <span className="font-mono text-[10.5px] font-semibold text-[#059669]">
                  Prof. Checked
                </span>
              </div>
              {LEADERBOARD_PREVIEW.map((entry) => (
                <div
                  key={entry.rank}
                  className="flex items-center justify-between text-[12.5px] py-1 border-t border-[#F1F5F9]"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono text-[11px] font-semibold text-[#5B4DFF] tabular-nums">
                      {entry.rank}
                    </span>
                    <span className="font-medium text-[#171B2A] truncate">
                      {entry.name}
                    </span>
                  </div>
                  <span className="font-mono text-[11.5px] font-semibold text-[#171B2A] tabular-nums">
                    {entry.score}
                  </span>
                </div>
              ))}
            </div>

            <div className="space-y-2">
              <div className="w-full inline-flex items-center justify-center gap-2 py-3 px-5 rounded-full bg-white border border-[#E2E8F0] text-[#64748B] text-[13.5px] font-semibold select-none">
                <Clock className="h-4 w-4 text-[#F59E0B]" />
                <span>Coming Soon</span>
              </div>
              <p className="text-center font-mono text-[10.5px] text-[#64748B]">
                Rolling out inside your Qoncepto workspace
              </p>
            </div>
          </div>
        </motion.div>

        {/* ========================================================= */}
        {/* DESKTOP HORIZONTAL PERFORATED TICKET PASS (Unchanged)     */}
        {/* ========================================================= */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={SPRING}
          className="hidden lg:block drop-shadow-[0_6px_24px_rgba(15,23,42,0.06)]"
        >
          <div className="qoncepto-ticket-card rounded-[24px] bg-white border border-[#E2E8F0] overflow-hidden grid grid-cols-[68%_32%]">
            {/* Left Main Exam Admit Pass Body (68%) */}
            <div className="p-7 sm:p-10 flex flex-col justify-between gap-6">
              <div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="rounded-full bg-[#FFE885] text-[#5E4400] px-3 py-1 font-mono text-[11px] font-semibold">
                    PROCTORED MOCK TESTS
                  </span>
                  <span className="rounded-full bg-[#FBCFE8] text-[#500724] px-3 py-1 font-mono text-[11px] font-semibold">
                    LIVE LEADERBOARD
                  </span>
                </div>

                <h2 className="mt-5 text-[28px] sm:text-[34px] font-bold tracking-[-0.02em] leading-[1.15] text-[#171B2A]">
                  Exam-Hall Proctored Mock Tests — Graded by Real Professors
                </h2>
                <p className="mt-3 text-[15px] sm:text-[15.5px] leading-[1.6] text-[#64748B] max-w-xl">
                  Experience real university exam pressure before finals.
                  Subject-wise mock tests in strict proctor mode, answer scripts
                  evaluated by real professors, and a live in-app leaderboard
                  for every batch.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-x-6 gap-y-2.5 text-[13px] text-[#64748B]">
                <span className="inline-flex items-center gap-2 font-medium text-[#171B2A]">
                  <Icon
                    icon="solar:shield-check-bold-duotone"
                    className="h-4.5 w-4.5 text-[#5B4DFF]"
                  />
                  Strict Proctor Mode
                </span>
                <span className="inline-flex items-center gap-2 font-medium text-[#171B2A]">
                  <Icon
                    icon="solar:diploma-verified-bold-duotone"
                    className="h-4.5 w-4.5 text-[#10B981]"
                  />
                  Evaluated by Real Professors
                </span>
                <span className="inline-flex items-center gap-2 font-medium text-[#171B2A]">
                  <Icon
                    icon="solar:cup-star-bold-duotone"
                    className="h-4.5 w-4.5 text-[#F59E0B]"
                  />
                  In-App Rank Leaderboard
                </span>
              </div>
            </div>

            {/* Right Perforated Exam Stub (32%) aligned with top & bottom 24px circular notches */}
            <div className="relative border-l border-dashed border-[#E2E8F0] bg-[#FAF8FF]/75 p-7 sm:p-9 flex flex-col justify-between gap-6">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-[#64748B]">
                    EXAM ADMIT PASS
                  </span>
                  <span className="font-mono text-[11px] font-semibold text-[#5B4DFF] tabular-nums">
                    ALL SUBJECTS
                  </span>
                </div>

                {/* Compact Leaderboard Preview */}
                <div className="mt-4 rounded-[16px] bg-white border border-[#E2E8F0] p-3.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-[#64748B]">
                      Batch Leaderboard
                    </span>
                    <span className="rounded-full bg-[#ECFDF5] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#10B981]">
                      Prof. Checked
                    </span>
                  </div>

                  {LEADERBOARD_PREVIEW.map((entry) => (
                    <div
                      key={entry.rank}
                      className="flex items-center justify-between text-[12px] py-1 border-t border-[#F1F5F9] first:border-t-0"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono text-[11px] font-semibold text-[#5B4DFF] tabular-nums">
                          {entry.rank}
                        </span>
                        <span className="font-medium text-[#171B2A] truncate">
                          {entry.name}
                        </span>
                      </div>
                      <span className="font-mono text-[11.5px] font-semibold text-[#171B2A] tabular-nums">
                        {entry.score}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="w-full inline-flex items-center justify-center gap-2 py-3.5 px-5 rounded-full bg-[#F8FAFC] border border-[#E2E8F0] text-[#64748B] text-[14px] font-semibold select-none">
                  <Clock className="h-4 w-4 text-[#F59E0B]" />
                  <span>Coming Soon</span>
                </div>
                <p className="text-center font-mono text-[11px] text-[#64748B]">
                  Rolling out inside your Qoncepto workspace
                </p>
              </div>
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
