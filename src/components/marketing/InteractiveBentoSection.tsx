"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Icon } from "@iconify/react";
import { CheckCircle2, Play, Sparkles } from "lucide-react";

const SPRING = { type: "spring" as const, stiffness: 300, damping: 25 };

type WorkspaceTab = "notes" | "videos" | "pyq";

const SEMESTER_SUBJECTS: Record<
  string,
  Array<{ code: string; title: string; units: number; credits: number }>
> = {
  "SEM-01": [
    { code: "BS-PH101", title: "Physics-I", units: 6, credits: 4 },
    { code: "BS-M101", title: "Mathematics-IA", units: 5, credits: 4 },
    { code: "ES-EE101", title: "Basic Electrical Engg.", units: 6, credits: 4 },
  ],
  "SEM-02": [
    { code: "BS-CH201", title: "Chemistry-I", units: 6, credits: 4 },
    { code: "BS-M201", title: "Mathematics-IIA", units: 5, credits: 4 },
    { code: "ES-CS201", title: "Programming (C)", units: 7, credits: 3 },
  ],
  "SEM-03": [
    { code: "PCC-CS301", title: "Data Structures & Algos", units: 6, credits: 3 },
    { code: "ESC-301", title: "Analog & Digital Elec.", units: 5, credits: 3 },
    { code: "PCC-CS302", title: "Computer Organization", units: 5, credits: 3 },
  ],
  "SEM-04": [
    { code: "PCC-CS401", title: "Discrete Mathematics", units: 5, credits: 4 },
    { code: "PCC-CS402", title: "Computer Architecture", units: 5, credits: 3 },
    { code: "PCC-CS404", title: "Design & Analysis of Algos", units: 6, credits: 3 },
  ],
};

const EXAM_EVE_TOPICS = [
  { id: "t1", title: "Maxwell’s Equations (Differential Form)", marks: "15M", highYield: true },
  { id: "t2", title: "Historical Vector Notation Overview", marks: "2M", highYield: false },
  { id: "t3", title: "Heisenberg Uncertainty Derivation", marks: "10M", highYield: true },
  { id: "t4", title: "Compton Shift & Recoil Electron", marks: "15M", highYield: true },
];

export function InteractiveBentoSection() {
  const [mobilePanel, setMobilePanel] = useState<"modes" | "semesters" | "exameve" | "flow">("modes");
  const [workspaceTab, setWorkspaceTab] = useState<WorkspaceTab>("notes");
  const [selectedSem, setSelectedSem] = useState<string>("SEM-01");
  const [videoSpeed, setVideoSpeed] = useState<string>("1.5x");
  const [examEveOnly, setExamEveOnly] = useState<boolean>(true);

  const semSubjects = SEMESTER_SUBJECTS[selectedSem] ?? SEMESTER_SUBJECTS["SEM-01"];

  return (
    <section id="workspace-preview" className="py-14 lg:py-24">
      <div className="max-w-7xl mx-auto px-5 sm:px-6 md:px-8">
        {/* Section Heading */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={SPRING}
          className="max-w-2xl mb-7 lg:mb-12"
        >
          <p className="lg:hidden font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-[#5B4DFF]">
            INSIDE THE WORKSPACE
          </p>
          <span className="hidden lg:inline-flex items-center gap-1.5 rounded-full bg-[#EEF2FF] px-3 py-1 font-mono text-[11px] font-semibold text-[#5B4DFF]">
            INSIDE THE WORKSPACE
          </span>
          <h2 className="mt-2 lg:mt-3 text-[28px] sm:text-[34px] lg:text-[40px] font-bold tracking-[-0.02em] leading-[1.15] text-[#171B2A]">
            One clean desk for notes, lectures, and exam weightage.
          </h2>
          <p className="mt-2.5 lg:mt-3 text-[14.5px] lg:text-[15.5px] leading-[1.6] text-[#64748B]">
            After signing in, you get free access to all semester notes. After
            purchasing a batch, you unlock the entire semester or full-year
            resources.
          </p>
        </motion.div>

        {/* ========================================================= */}
        {/* MOBILE-DEDICATED UNIFIED WORKSPACE DECK (< 1024px)        */}
        {/* ========================================================= */}
        <div className="lg:hidden rounded-[22px] bg-white border border-[#E2E8F0] p-4 shadow-[0_6px_24px_-8px_rgba(15,23,42,0.07)]">
          {/* Top 4-Tab Segmented Switcher */}
          <div
            role="tablist"
            aria-label="Explore workspace features"
            className="grid grid-cols-4 gap-1 rounded-[14px] bg-[#F8FAFC] border border-[#E2E8F0] p-1"
          >
            {(
              [
                { id: "modes", label: "Modes" },
                { id: "semesters", label: "Semesters" },
                { id: "exameve", label: "Exam-Eve" },
                { id: "flow", label: "3-Step" },
              ] as const
            ).map((tab) => {
              const active = mobilePanel === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setMobilePanel(tab.id)}
                  className={`relative py-2 rounded-[10px] text-[11.5px] font-semibold transition-colors cursor-pointer ${
                    active ? "text-white" : "text-[#64748B]"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="mobile-workspace-panel-tab"
                      transition={SPRING}
                      className="absolute inset-0 rounded-[10px] bg-[#171B2A]"
                    />
                  )}
                  <span className="relative z-10">{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* Active Phone Workspace Panel */}
          <div className="mt-4">
            <AnimatePresence mode="wait">
              {mobilePanel === "modes" && (
                <motion.div
                  key="m-modes"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.16 }}
                  className="space-y-3"
                >
                  <div className="grid grid-cols-3 gap-1 rounded-full bg-[#FAF8FF] border border-[#E2E8F0] p-1">
                    {(
                      [
                        { id: "notes", label: "Notes" },
                        { id: "videos", label: "Lectures" },
                        { id: "pyq", label: "PYQ Map" },
                      ] as const
                    ).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setWorkspaceTab(t.id)}
                        className={`py-1.5 rounded-full text-[11.5px] font-semibold transition-colors cursor-pointer ${
                          workspaceTab === t.id
                            ? "bg-[#5B4DFF] text-white"
                            : "text-[#64748B]"
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>

                  {workspaceTab === "notes" && (
                    <div className="space-y-2">
                      {[
                        { unit: "UNIT 01", name: "Oscillations", color: "#5B4DFF", pages: "12p" },
                        { unit: "UNIT 02", name: "EM Waves", color: "#10B981", pages: "18p" },
                        { unit: "UNIT 03", name: "Quantum Mechanics", color: "#F59E0B", pages: "15p" },
                      ].map((ch) => (
                        <div
                          key={ch.unit}
                          className="relative overflow-hidden rounded-[14px] bg-[#FAF8FF] border border-[#E2E8F0] px-3.5 py-2.5 flex items-center justify-between gap-2"
                        >
                          <span
                            style={{ backgroundColor: ch.color }}
                            className="absolute inset-y-0 left-0 w-1"
                          />
                          <div className="pl-1.5 min-w-0">
                            <p className="text-[13.5px] font-semibold text-[#171B2A] truncate">
                              {ch.name}
                            </p>
                            <span className="font-mono text-[10.5px] text-[#64748B] tabular-nums">
                              {ch.unit} · Verified Derivation
                            </span>
                          </div>
                          <span className="font-mono text-[11px] font-semibold text-[#64748B] tabular-nums shrink-0">
                            {ch.pages}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {workspaceTab === "videos" && (
                    <div className="space-y-2.5">
                      <div className="rounded-[14px] bg-[#FAF8FF] border border-[#E2E8F0] p-3.5">
                        <div className="flex items-center gap-3">
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#EEF2FF] text-[#5B4DFF]">
                            <Play className="h-3.5 w-3.5 fill-current translate-x-[1px]" />
                          </span>
                          <div className="min-w-0">
                            <p className="text-[13px] font-semibold text-[#171B2A] truncate">
                              9.1 · Introduction to Quantum Physics
                            </p>
                            <p className="font-mono text-[10.5px] text-[#64748B] tabular-nums">
                              BS-PH101 · 24:36 · Floating PiP
                            </p>
                          </div>
                        </div>
                        <div className="mt-3 pt-2.5 border-t border-[#E2E8F0] flex items-center justify-between">
                          <span className="font-mono text-[10.5px] text-[#64748B]">
                            Playback speed · ±5s skip
                          </span>
                          <div className="flex items-center gap-1">
                            {["1x", "1.5x", "2x"].map((spd) => (
                              <button
                                key={spd}
                                type="button"
                                onClick={() => setVideoSpeed(spd)}
                                className={`px-2 py-0.5 rounded-full font-mono text-[10.5px] font-semibold tabular-nums cursor-pointer ${
                                  videoSpeed === spd
                                    ? "bg-[#171B2A] text-white"
                                    : "bg-white border border-[#E2E8F0] text-[#64748B]"
                                }`}
                              >
                                {spd}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {workspaceTab === "pyq" && (
                    <div className="space-y-2">
                      {[
                        { topic: "Wave Optics & Diffraction", freq: 92, marks: "15M" },
                        { topic: "Maxwell’s EM Equations", freq: 84, marks: "15M" },
                        { topic: "Heisenberg & Compton Shift", freq: 76, marks: "10M" },
                      ].map((row) => (
                        <div
                          key={row.topic}
                          className="rounded-[14px] bg-[#FAF8FF] border border-[#E2E8F0] p-3"
                        >
                          <div className="flex items-center justify-between gap-2 text-[12.5px]">
                            <span className="font-semibold text-[#171B2A] truncate">
                              {row.topic}
                            </span>
                            <span className="font-mono text-[11px] font-semibold text-[#D97706] tabular-nums shrink-0">
                              {row.marks}
                            </span>
                          </div>
                          <div className="mt-2 h-1.5 w-full rounded-full bg-white overflow-hidden">
                            <div
                              style={{ width: `${row.freq}%` }}
                              className="h-full rounded-full bg-[#5B4DFF]"
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </motion.div>
              )}

              {mobilePanel === "semesters" && (
                <motion.div
                  key="m-semesters"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.16 }}
                  className="space-y-3"
                >
                  <div className="grid grid-cols-4 gap-1 rounded-full bg-[#FAF8FF] border border-[#E2E8F0] p-1">
                    {Object.keys(SEMESTER_SUBJECTS).map((sem) => (
                      <button
                        key={sem}
                        type="button"
                        onClick={() => setSelectedSem(sem)}
                        className={`py-1.5 rounded-full font-mono text-[11px] font-semibold tabular-nums transition-colors cursor-pointer ${
                          sem === selectedSem
                            ? "bg-white text-[#171B2A] border border-[#E2E8F0] shadow-2xs"
                            : "text-[#64748B]"
                        }`}
                      >
                        {sem}
                      </button>
                    ))}
                  </div>
                  <div className="space-y-2">
                    {semSubjects.map((subj) => (
                      <div
                        key={subj.code}
                        className="flex items-center justify-between gap-3 rounded-[14px] bg-[#FAF8FF] border border-[#E2E8F0] px-3.5 py-2.5"
                      >
                        <div className="min-w-0">
                          <span className="font-mono text-[10.5px] font-semibold text-[#5B4DFF] tabular-nums">
                            {subj.code}
                          </span>
                          <p className="text-[13.5px] font-semibold text-[#171B2A] truncate">
                            {subj.title}
                          </p>
                        </div>
                        <span className="font-mono text-[11px] font-semibold text-[#64748B] tabular-nums shrink-0">
                          {subj.units}u · {subj.credits}Cr
                        </span>
                      </div>
                    ))}
                  </div>
                </motion.div>
              )}

              {mobilePanel === "exameve" && (
                <motion.div
                  key="m-exameve"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.16 }}
                  className="space-y-3"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-[14px] font-semibold text-[#171B2A]">
                        Highlight 10–15M topics only
                      </p>
                      <p className="text-[12px] text-[#64748B]">
                        Dim low-weightage filler before exam night.
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={examEveOnly}
                      aria-label="Toggle exam-eve high-yield filter"
                      onClick={() => setExamEveOnly((v) => !v)}
                      className={`relative h-7 w-12 shrink-0 rounded-full p-1 transition-colors cursor-pointer ${
                        examEveOnly ? "bg-[#5B4DFF]" : "bg-[#E2E8F0]"
                      }`}
                    >
                      <motion.span
                        layout
                        transition={SPRING}
                        className={`block h-5 w-5 rounded-full bg-white shadow-xs ${
                          examEveOnly ? "ml-auto" : "ml-0"
                        }`}
                      />
                    </button>
                  </div>
                  <div className="space-y-2">
                    {EXAM_EVE_TOPICS.map((item) => {
                      const dimmed = examEveOnly && !item.highYield;
                      return (
                        <div
                          key={item.id}
                          className={`flex items-center justify-between gap-2.5 rounded-[13px] px-3 py-2.5 border transition-opacity duration-200 ${
                            dimmed
                              ? "opacity-35 bg-[#F8FAFC] border-[#E2E8F0]"
                              : item.highYield && examEveOnly
                              ? "bg-[#EEF2FF]/75 border-[#5B4DFF]/25"
                              : "bg-[#FAF8FF] border-[#E2E8F0]"
                          }`}
                        >
                          <span className="text-[12.5px] font-medium text-[#171B2A] truncate">
                            {item.title}
                          </span>
                          <span className="font-mono text-[11px] font-semibold text-[#171B2A] tabular-nums shrink-0">
                            {item.marks}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </motion.div>
              )}

              {mobilePanel === "flow" && (
                <motion.div
                  key="m-flow"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.16 }}
                  className="space-y-2.5"
                >
                  {[
                    {
                      step: "01",
                      icon: "solar:document-text-bold-duotone",
                      tint: "bg-[#EEF2FF] text-[#5B4DFF]",
                      title: "Open your subject code",
                      desc: "Pick your semester and exact MAKAUT code in seconds.",
                    },
                    {
                      step: "02",
                      icon: "solar:play-circle-bold-duotone",
                      tint: "bg-[#ECFDF5] text-[#059669]",
                      title: "Watch & derive cleanly",
                      desc: "Follow chapter-scoped videos beside verified step proofs.",
                    },
                    {
                      step: "03",
                      icon: "solar:medal-ribbons-star-bold-duotone",
                      tint: "bg-[#FDF2F8] text-[#DB2777]",
                      title: "Lock in repeated PYQs",
                      desc: "Revise 10–15 mark university patterns before exam morning.",
                    },
                  ].map((beat) => (
                    <div
                      key={beat.step}
                      className="flex items-start gap-3 rounded-[14px] bg-[#FAF8FF] border border-[#E2E8F0] p-3"
                    >
                      <span
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] ${beat.tint}`}
                      >
                        <Icon icon={beat.icon} className="h-4.5 w-4.5" />
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[10.5px] font-semibold text-[#64748B]">
                            {beat.step}
                          </span>
                          <h4 className="text-[13.5px] font-semibold text-[#171B2A]">
                            {beat.title}
                          </h4>
                        </div>
                        <p className="mt-0.5 text-[12.5px] leading-[1.5] text-[#64748B]">
                          {beat.desc}
                        </p>
                      </div>
                    </div>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* ========================================================= */}
        {/* DESKTOP ASYMMETRICAL 12-COLUMN BENTO GRID (Unchanged)     */}
        {/* ========================================================= */}
        <div className="hidden lg:grid grid-cols-12 gap-5">
          {/* ========================================================= */}
          {/* TILE 1 (7 cols): Interactive Mode Switcher Preview        */}
          {/* ========================================================= */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={SPRING}
            className="lg:col-span-7 rounded-[24px] bg-white border border-[#E2E8F0] p-6 sm:p-7 shadow-[0_4px_24px_-4px_rgba(15,23,42,0.06)] flex flex-col justify-between"
          >
            <div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-10 w-10 items-center justify-center rounded-[14px] bg-[#EEF2FF] text-[#5B4DFF]">
                    <Icon
                      icon="solar:layers-minimalistic-bold-duotone"
                      className="h-5 w-5"
                    />
                  </span>
                  <div>
                    <h3 className="text-[19px] font-semibold tracking-[-0.015em] text-[#171B2A]">
                      Switch study modes in one click
                    </h3>
                    <p className="text-[13px] text-[#64748B]">
                      Notes, HD lectures, and PYQ frequency live side by side.
                    </p>
                  </div>
                </div>

                {/* Spring layoutId Pill Tabs */}
                <div className="inline-flex items-center gap-1 rounded-full bg-[#F8FAFC] border border-[#E2E8F0] p-1">
                  {(
                    [
                      { id: "notes", label: "Chapter Notes" },
                      { id: "videos", label: "Lectures" },
                      { id: "pyq", label: "PYQ Map" },
                    ] as const
                  ).map((tab) => {
                    const active = workspaceTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setWorkspaceTab(tab.id)}
                        className={`relative px-3 py-1.5 rounded-full text-[12px] font-semibold transition-colors cursor-pointer ${
                          active
                            ? "text-white"
                            : "text-[#64748B] hover:text-[#171B2A]"
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="bento-mode-tab"
                            transition={SPRING}
                            className="absolute inset-0 rounded-full bg-[#5B4DFF]"
                          />
                        )}
                        <span className="relative z-10">{tab.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Interactive Mode Canvas */}
              <div className="mt-6 rounded-[16px] bg-[#FAF8FF] border border-[#E2E8F0] p-4 sm:p-5 min-h-[218px]">
                <AnimatePresence mode="wait">
                  {workspaceTab === "notes" && (
                    <motion.div
                      key="notes"
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.18 }}
                      className="space-y-3"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        {[
                          { unit: "UNIT 01", name: "Oscillations", color: "#5B4DFF", pages: "12p" },
                          { unit: "UNIT 02", name: "EM Waves", color: "#10B981", pages: "18p" },
                          { unit: "UNIT 03", name: "Quantum", color: "#F59E0B", pages: "15p" },
                        ].map((ch) => (
                          <div
                            key={ch.unit}
                            className="relative overflow-hidden rounded-[14px] bg-white border border-[#E2E8F0] p-3 pr-4"
                          >
                            <span
                              style={{ backgroundColor: ch.color }}
                              className="absolute inset-y-0 right-0 w-1.5"
                            />
                            <span className="font-mono text-[10px] font-semibold text-[#64748B] tabular-nums">
                              {ch.unit} · {ch.pages}
                            </span>
                            <p className="mt-0.5 text-[13.5px] font-semibold text-[#171B2A]">
                              {ch.name}
                            </p>
                          </div>
                        ))}
                      </div>

                      <div className="rounded-[14px] bg-white border border-[#E2E8F0] p-3.5 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <span className="font-mono text-[11px] font-semibold text-[#5B4DFF]">
                            DERIVATION · p. 07
                          </span>
                          <p className="mt-0.5 font-mono text-[13px] font-medium text-[#171B2A] truncate">
                            ∇ × E = −∂B/∂t  ⇒  ∇²E = μ₀ε₀ · ∂²E/∂t²
                          </p>
                        </div>
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#ECFDF5] px-2.5 py-1 text-[11px] font-semibold text-[#10B981] shrink-0">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Verified
                        </span>
                      </div>
                    </motion.div>
                  )}

                  {workspaceTab === "videos" && (
                    <motion.div
                      key="videos"
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.18 }}
                      className="space-y-3"
                    >
                      <div className="flex items-center justify-between gap-3 rounded-[14px] bg-white border border-[#E2E8F0] p-3.5">
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#EEF2FF] text-[#5B4DFF]">
                            <Play className="h-4 w-4 fill-current translate-x-[1px]" />
                          </span>
                          <div className="min-w-0">
                            <p className="text-[13.5px] font-semibold text-[#171B2A] truncate">
                              9.1 · Introduction to Quantum Physics
                            </p>
                            <p className="font-mono text-[11px] text-[#64748B] tabular-nums">
                              BS-PH101 · 24:36 · Floating PiP Ready
                            </p>
                          </div>
                        </div>

                        {/* Interactive Playback Speed Switcher */}
                        <div className="flex items-center gap-1 rounded-full bg-[#F8FAFC] border border-[#E2E8F0] p-1 shrink-0">
                          {["1x", "1.5x", "2x"].map((spd) => (
                            <button
                              key={spd}
                              type="button"
                              onClick={() => setVideoSpeed(spd)}
                              className={`px-2 py-0.5 rounded-full font-mono text-[11px] font-semibold tabular-nums transition-colors cursor-pointer ${
                                videoSpeed === spd
                                  ? "bg-[#171B2A] text-white"
                                  : "text-[#64748B] hover:text-[#171B2A]"
                              }`}
                            >
                              {spd}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        <div className="rounded-[14px] bg-white border border-[#E2E8F0] p-3">
                          <span className="font-mono text-[10.5px] font-semibold text-[#5B4DFF]">
                            PICTURE-IN-PICTURE
                          </span>
                          <p className="mt-1 text-[12.5px] text-[#64748B]">
                            Float lectures on any screen corner while reading
                            chapter derivations.
                          </p>
                        </div>
                        <div className="rounded-[14px] bg-white border border-[#E2E8F0] p-3">
                          <span className="font-mono text-[10.5px] font-semibold text-[#10B981]">
                            ±5s PRECISION SKIP
                          </span>
                          <p className="mt-1 text-[12.5px] text-[#64748B]">
                            Rewind tough calculus steps cleanly at{" "}
                            <span className="font-mono font-semibold text-[#171B2A]">
                              {videoSpeed}
                            </span>{" "}
                            speed.
                          </p>
                        </div>
                      </div>
                    </motion.div>
                  )}

                  {workspaceTab === "pyq" && (
                    <motion.div
                      key="pyq"
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.18 }}
                      className="space-y-3"
                    >
                      {[
                        { topic: "Wave Optics & Diffraction", freq: 92, years: "8 of 10 yrs", marks: "15M" },
                        { topic: "Maxwell’s EM Equations", freq: 84, years: "7 of 10 yrs", marks: "15M" },
                        { topic: "Heisenberg & Compton Shift", freq: 76, years: "6 of 10 yrs", marks: "10M" },
                      ].map((row) => (
                        <div
                          key={row.topic}
                          className="rounded-[14px] bg-white border border-[#E2E8F0] p-3"
                        >
                          <div className="flex items-center justify-between gap-2 text-[12.5px]">
                            <span className="font-semibold text-[#171B2A] truncate">
                              {row.topic}
                            </span>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="font-mono text-[11px] text-[#64748B] tabular-nums">
                                {row.years}
                              </span>
                              <span className="rounded-full bg-[#FFFBEB] border border-[#F59E0B]/25 px-2 py-0.5 font-mono text-[10.5px] font-semibold text-[#F59E0B] tabular-nums">
                                {row.marks}
                              </span>
                            </div>
                          </div>
                          <div className="mt-2 h-1.5 w-full rounded-full bg-[#F8FAFC] overflow-hidden">
                            <motion.div
                              initial={{ width: 0 }}
                              animate={{ width: `${row.freq}%` }}
                              transition={SPRING}
                              className="h-full rounded-full bg-[#5B4DFF]"
                            />
                          </div>
                        </div>
                      ))}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </motion.div>

          {/* ========================================================= */}
          {/* TILE 2 (5 cols): Filterable Semester Subject Explorer     */}
          {/* ========================================================= */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ ...SPRING, delay: 0.06 }}
            className="lg:col-span-5 rounded-[24px] bg-white border border-[#E2E8F0] p-6 sm:p-7 shadow-[0_4px_24px_-4px_rgba(15,23,42,0.06)] flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center gap-2.5">
                <span className="flex h-10 w-10 items-center justify-center rounded-[14px] bg-[#D9F99D] text-[#1A2E05]">
                  <Icon
                    icon="solar:book-bookmark-bold-duotone"
                    className="h-5 w-5"
                  />
                </span>
                <div>
                  <h3 className="text-[19px] font-semibold tracking-[-0.015em] text-[#171B2A]">
                    Every MAKAUT semester
                  </h3>
                  <p className="text-[13px] text-[#64748B]">
                    Filter by semester to inspect mapped codes.
                  </p>
                </div>
              </div>

              {/* Semester Pill Track */}
              <div className="mt-5 flex items-center gap-1.5 p-1 rounded-full bg-[#F8FAFC] border border-[#E2E8F0]">
                {Object.keys(SEMESTER_SUBJECTS).map((sem) => {
                  const active = sem === selectedSem;
                  return (
                    <button
                      key={sem}
                      type="button"
                      onClick={() => setSelectedSem(sem)}
                      className={`relative flex-1 py-1.5 rounded-full font-mono text-[11.5px] font-semibold tabular-nums transition-colors cursor-pointer ${
                        active
                          ? "text-[#171B2A]"
                          : "text-[#64748B] hover:text-[#171B2A]"
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="bento-sem-pill"
                          transition={SPRING}
                          className="absolute inset-0 rounded-full bg-white border border-[#E2E8F0] shadow-2xs"
                        />
                      )}
                      <span className="relative z-10">{sem}</span>
                    </button>
                  );
                })}
              </div>

              {/* Filtered Subject Chips */}
              <AnimatePresence mode="wait">
                <motion.div
                  key={selectedSem}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.16 }}
                  className="mt-4 space-y-2.5"
                >
                  {semSubjects.map((subj) => (
                    <div
                      key={subj.code}
                      className="flex items-center justify-between gap-3 rounded-[16px] bg-[#FAF8FF] border border-[#E2E8F0] px-4 py-3"
                    >
                      <div className="min-w-0">
                        <span className="font-mono text-[11px] font-semibold text-[#5B4DFF] tabular-nums">
                          {subj.code}
                        </span>
                        <p className="text-[14px] font-semibold text-[#171B2A] truncate">
                          {subj.title}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="inline-block rounded-full bg-white border border-[#E2E8F0] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#171B2A] tabular-nums">
                          {subj.units} Units
                        </span>
                        <p className="mt-0.5 font-mono text-[10.5px] text-[#64748B] tabular-nums">
                          {subj.credits} Cr
                        </p>
                      </div>
                    </div>
                  ))}
                </motion.div>
              </AnimatePresence>
            </div>
          </motion.div>

          {/* ========================================================= */}
          {/* TILE 3 (5 cols): Interactive Exam-Eve Focus Toggle        */}
          {/* ========================================================= */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ ...SPRING, delay: 0.08 }}
            className="lg:col-span-5 rounded-[24px] bg-white border border-[#E2E8F0] p-6 sm:p-7 shadow-[0_4px_24px_-4px_rgba(15,23,42,0.06)]"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="inline-flex items-center gap-1 rounded-full bg-[#FFFBEB] px-2.5 py-0.5 text-[11px] font-semibold text-[#F59E0B]">
                  <Sparkles className="h-3 w-3" />
                  Exam-Eve Filter
                </span>
                <h3 className="mt-2 text-[19px] font-semibold tracking-[-0.015em] text-[#171B2A]">
                  Focus on mark-bearing topics
                </h3>
              </div>

              {/* Tactile Spring Toggle Switch */}
              <button
                type="button"
                role="switch"
                aria-checked={examEveOnly}
                aria-label="Toggle exam-eve high-yield filter"
                onClick={() => setExamEveOnly((v) => !v)}
                className={`relative h-7 w-12 shrink-0 rounded-full p-1 transition-colors cursor-pointer ${
                  examEveOnly ? "bg-[#5B4DFF]" : "bg-[#E2E8F0]"
                }`}
              >
                <motion.span
                  layout
                  transition={SPRING}
                  className={`block h-5 w-5 rounded-full bg-white shadow-xs ${
                    examEveOnly ? "ml-auto" : "ml-0"
                  }`}
                />
              </button>
            </div>

            <div className="mt-5 space-y-2">
              {EXAM_EVE_TOPICS.map((item) => {
                const dimmed = examEveOnly && !item.highYield;
                return (
                  <motion.div
                    key={item.id}
                    animate={{ opacity: dimmed ? 0.36 : 1, scale: dimmed ? 0.985 : 1 }}
                    transition={SPRING}
                    className={`flex items-center justify-between gap-3 rounded-[14px] px-3.5 py-2.5 border ${
                      item.highYield && examEveOnly
                        ? "bg-[#EEF2FF]/75 border-[#5B4DFF]/25"
                        : "bg-[#F8FAFC] border-[#E2E8F0]"
                    }`}
                  >
                    <span className="text-[13px] font-medium text-[#171B2A] truncate">
                      {item.title}
                    </span>
                    <span
                      className={`font-mono text-[11px] font-semibold px-2 py-0.5 rounded-full tabular-nums shrink-0 ${
                        item.highYield
                          ? "bg-[#D9F99D] text-[#1A2E05]"
                          : "bg-white border border-[#E2E8F0] text-[#64748B]"
                      }`}
                    >
                      {item.marks}
                    </span>
                  </motion.div>
                );
              })}
            </div>
          </motion.div>

          {/* ========================================================= */}
          {/* TILE 4 (7 cols): Minimal 3-Beat Academic Rhythm           */}
          {/* ========================================================= */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ ...SPRING, delay: 0.1 }}
            className="lg:col-span-7 rounded-[24px] bg-white border border-[#E2E8F0] p-6 sm:p-7 shadow-[0_4px_24px_-4px_rgba(15,23,42,0.06)] flex flex-col justify-between"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-[19px] font-semibold tracking-[-0.015em] text-[#171B2A]">
                  How a week before finals actually feels here
                </h3>
                <p className="mt-1 text-[13.5px] text-[#64748B]">
                  No 40-tab chaos. Just one linear path from unit outline to
                  writing full-credit answers.
                </p>
              </div>
              <span className="rounded-full bg-[#FBCFE8] text-[#500724] px-3 py-1 font-mono text-[11px] font-semibold">
                ZERO NOISE
              </span>
            </div>

            <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              {[
                {
                  step: "01",
                  icon: "solar:document-text-bold-duotone",
                  tint: "bg-[#EEF2FF] text-[#5B4DFF]",
                  title: "Open your code",
                  desc: "Pick your semester and exact MAKAUT subject code in seconds.",
                },
                {
                  step: "02",
                  icon: "solar:play-circle-bold-duotone",
                  tint: "bg-[#D9F99D] text-[#1A2E05]",
                  title: "Watch & derive",
                  desc: "Follow chapter-scoped videos alongside verified step-by-step proofs.",
                },
                {
                  step: "03",
                  icon: "solar:medal-ribbons-star-bold-duotone",
                  tint: "bg-[#FBCFE8] text-[#500724]",
                  title: "Lock in PYQs",
                  desc: "Revise repeated 10–15 mark university patterns before exam morning.",
                },
              ].map((beat) => (
                <div
                  key={beat.step}
                  className="rounded-[16px] bg-[#FAF8FF] border border-[#E2E8F0] p-4 flex flex-col justify-between"
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`flex h-10 w-10 items-center justify-center rounded-[12px] ${beat.tint}`}
                    >
                      <Icon icon={beat.icon} className="h-5 w-5" />
                    </span>
                    <span className="font-mono text-[12px] font-semibold text-[#64748B] tabular-nums">
                      {beat.step}
                    </span>
                  </div>
                  <div className="mt-4">
                    <h4 className="text-[15px] font-semibold text-[#171B2A]">
                      {beat.title}
                    </h4>
                    <p className="mt-1 text-[13px] leading-[1.55] text-[#64748B]">
                      {beat.desc}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
