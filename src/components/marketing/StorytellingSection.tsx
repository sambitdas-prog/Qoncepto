"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  motion,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
  type MotionValue,
} from "motion/react";
import { Icon } from "@iconify/react";
import { ArrowRight } from "lucide-react";
import { LogoImage } from "@/components/brand/Logo";

/**
 * Hand-crafted minimalist editorial SVG: B.Tech student overwhelmed by scattered links & tangled chaos.
 */
function VagabondScholarSvg({ className = "w-44 h-40" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 220 200"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <circle cx="110" cy="108" r="76" fill="#EEF2FF" />
      <circle cx="160" cy="54" r="22" fill="#FBCFE8" opacity="0.7" />
      <path
        d="M84 36 C86 24, 102 22, 100 34 C98 44, 114 44, 118 32 C122 20, 136 25, 132 37 C129 45, 140 48, 144 41"
        stroke="#5B4DFF"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M64 50 L70 54 M62 60 L69 60 M154 46 L149 52"
        stroke="#F59E0B"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <path
        d="M58 172 C62 134, 82 122, 110 122 C138 122, 158 134, 162 172 Z"
        fill="#E0E7FF"
        stroke="#171B2A"
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
      <rect
        x="101"
        y="108"
        width="18"
        height="18"
        rx="7"
        fill="#FFFFFF"
        stroke="#171B2A"
        strokeWidth="2.4"
      />
      <circle
        cx="110"
        cy="86"
        r="27"
        fill="#FFFFFF"
        stroke="#171B2A"
        strokeWidth="2.4"
      />
      <path
        d="M84 82 C85 60, 104 54, 122 59 C133 62, 138 72, 136 82 C127 72, 115 68, 98 73 C91 75, 87 78, 84 82 Z"
        fill="#171B2A"
      />
      <rect
        x="91"
        y="82"
        width="15"
        height="11"
        rx="4"
        fill="#FAF8FF"
        stroke="#171B2A"
        strokeWidth="2"
      />
      <rect
        x="114"
        y="82"
        width="15"
        height="11"
        rx="4"
        fill="#FAF8FF"
        stroke="#171B2A"
        strokeWidth="2"
      />
      <path d="M106 87 L114 87" stroke="#171B2A" strokeWidth="2" />
      <circle cx="98.5" cy="87.5" r="1.8" fill="#171B2A" />
      <circle cx="121.5" cy="87.5" r="1.8" fill="#171B2A" />
      <path
        d="M104 102 Q110 98 116 102"
        stroke="#171B2A"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <ellipse cx="90" cy="96" rx="4" ry="2.2" fill="#FBCFE8" />
      <ellipse cx="130" cy="96" rx="4" ry="2.2" fill="#FBCFE8" />
      <path
        d="M66 154 L154 154 L148 176 L72 176 Z"
        fill="#FFFFFF"
        stroke="#171B2A"
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
      <rect
        x="77"
        y="134"
        width="66"
        height="34"
        rx="6"
        fill="#FAF8FF"
        stroke="#171B2A"
        strokeWidth="2.4"
      />
      <path
        d="M104 146 L116 158 M116 146 L104 158"
        stroke="#E11D48"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      <path
        d="M36 176 L184 176"
        stroke="#CBD5E1"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

/**
 * Hand-crafted minimalist editorial SVG: Calm, confident B.Tech scholar mastering Qoncepto notes.
 */
function CalmMasteryScholarSvg({
  className = "w-14 h-14",
}: {
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 120 120"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <circle cx="60" cy="60" r="52" fill="#EEF2FF" />
      <circle cx="94" cy="28" r="12" fill="#D9F99D" />
      <path
        d="M32 36 L60 24 L88 36 L60 48 Z"
        fill="#5B4DFF"
        stroke="#171B2A"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <path
        d="M84 38 L84 52"
        stroke="#171B2A"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <circle
        cx="84"
        cy="54"
        r="3"
        fill="#D9F99D"
        stroke="#171B2A"
        strokeWidth="1.6"
      />
      <path
        d="M28 106 C32 82, 44 76, 60 76 C76 76, 88 82, 92 106 Z"
        fill="#FFFFFF"
        stroke="#171B2A"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <circle
        cx="60"
        cy="58"
        r="18"
        fill="#FFFFFF"
        stroke="#171B2A"
        strokeWidth="2.2"
      />
      <path
        d="M51 56 Q54 53 57 56 M63 56 Q66 53 69 56"
        stroke="#171B2A"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M54 65 Q60 70 66 65"
        stroke="#171B2A"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <circle cx="94" cy="28" r="7" fill="#10B981" />
      <path
        d="M90.5 28 L93 30.5 L97.5 25.5"
        stroke="#FFFFFF"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

type EcosystemPillar = {
  id: string;
  step: string;
  icon: string;
  iconBg: string;
  label: string;
  title: string;
  desc: string;
  metaLeft: string;
  metaRight: string;
  cardBg: string;
  borderColor: string;
  restX: number;
  restY: number;
  restRotate: number;
  entryRotate: number;
};

const SOLUTION_PILLARS: readonly EcosystemPillar[] = [
  {
    id: "free-notes",
    step: "01",
    icon: "solar:document-text-bold-duotone",
    iconBg: "bg-[#ECFDF5] text-[#059669]",
    label: "Free of Cost",
    title: "Exam-Oriented Notes",
    desc: "High-quality, syllabus-mapped Notes with clean step-by-step derivations—completely free inside Qoncepto.",
    metaLeft: "1:1 AICTE · University Mapped",
    metaRight: "₹0 · Open Access",
    cardBg: "linear-gradient(135deg, #FFFEFB 26%, #F4FBF6 70%, #E8F6EE 100%)",
    borderColor: "#D6EBE0",
    restX: -16,
    restY: 16,
    restRotate: -3.2,
    entryRotate: -1.6,
  },
  {
    id: "prof-videos",
    step: "02",
    icon: "solar:videocamera-record-bold-duotone",
    iconBg: "bg-[#EEF2FF] text-[#5B4DFF]",
    label: "1st Lecture Free",
    title: "Senior Professor Lectures",
    desc: "Chapter-wise, topic-oriented HD lectures taught by senior professors. Every chapter’s first video is free on Qoncepto & YouTube.",
    metaLeft: "App + YouTube Preview",
    metaRight: "HD · Floating PiP",
    cardBg: "linear-gradient(135deg, #FFFEFB 26%, #F3F5FF 70%, #E9EDFF 100%)",
    borderColor: "#D8E0F8",
    restX: 16,
    restY: 14,
    restRotate: 2.9,
    entryRotate: 1.5,
  },
  {
    id: "short-notes",
    step: "03",
    icon: "solar:notes-minimalistic-bold-duotone",
    iconBg: "bg-[#FFFBEB] text-[#D97706]",
    label: "Exam-Eve Ready",
    title: "Chapter Short Notes",
    desc: "Crisp formula sheets, key theorems, and rapid-revision summaries distilled for every chapter so last-night prep stays calm.",
    metaLeft: "Formula & Proof Digest",
    metaRight: "p. 01 → p. 04 / unit",
    cardBg: "linear-gradient(135deg, #FFFEFB 26%, #FEF9EE 70%, #FAF0DA 100%)",
    borderColor: "#EEDFC2",
    restX: -13,
    restY: -10,
    restRotate: -2.2,
    entryRotate: -1.4,
  },
  {
    id: "lecture-ppts",
    step: "04",
    icon: "solar:presentation-graph-bold-duotone",
    iconBg: "bg-[#F5F3FF] text-[#7C3AED]",
    label: "Every Lecture",
    title: "Lecture PPT Decks",
    desc: "Clean visual slide decks paired directly with every video lecture—review diagrams and solved steps in seconds without re-watching.",
    metaLeft: "Synced With Every Video",
    metaRight: "Visual Slide Recall",
    cardBg: "linear-gradient(135deg, #FFFEFB 26%, #F7F4FF 70%, #EFE9FE 100%)",
    borderColor: "#E2D9F7",
    restX: 14,
    restY: -8,
    restRotate: 2.3,
    entryRotate: 1.4,
  },
  {
    id: "proctored-mocks",
    step: "05",
    icon: "solar:diploma-verified-bold-duotone",
    iconBg: "bg-[#FDF2F8] text-[#DB2777]",
    label: "Professor Checked",
    title: "Proctored Mock Tests",
    desc: "Real semester rules and exam-hall pressure—your answer scripts are evaluated by real professors with an in-app batch leaderboard.",
    metaLeft: "Strict Proctor Mode",
    metaRight: "Live Rank Board",
    cardBg: "linear-gradient(135deg, #FFFEFB 26%, #FDF4F8 70%, #F9E9F1 100%)",
    borderColor: "#EFD6E3",
    restX: -8,
    restY: 11,
    restRotate: -1.5,
    entryRotate: -1.2,
  },
  {
    id: "affordable",
    step: "06",
    icon: "solar:wallet-money-bold-duotone",
    iconBg: "bg-[#ECFEFF] text-[#0D9488]",
    label: "From ₹599 / Sem",
    title: "Student-Friendly Pricing",
    desc: "The entire professor-led ecosystem—notes, HD lectures, PPTs, short notes, and graded mocks—at a fraction of coaching fees.",
    metaLeft: "1st Sem ₹599 · Full Yr ₹999",
    metaRight: "Zero Hidden Fees",
    cardBg: "linear-gradient(135deg, #FFFEFB 26%, #F2FAFA 70%, #E6F5F5 100%)",
    borderColor: "#D2E9EA",
    restX: 0,
    restY: 0,
    restRotate: 0,
    entryRotate: 1.2,
  },
];

// Normalized timeline constants for the 6 sequential stacked cards (0.49 -> 0.88)
const STACK_START = 0.49;
const CARD_SLICE = 0.065;
const CARD_ENTER_LEN = 0.044;

/**
 * Single physical card in the Stage 3 scattered stacking deck.
 * Lands level on top, then settles into its own organic scattered angle & edge
 * offset as newer cards stack over it so real creamy-gradient edges peek out.
 * Uses GPU-only `transform` + `opacity` with zero React re-renders during scroll.
 */
function StackedEcosystemCard({
  item,
  index,
  progress,
}: {
  item: EcosystemPillar;
  index: number;
  progress: MotionValue<number>;
}) {
  const total = SOLUTION_PILLARS.length;
  const enterStart = STACK_START + index * CARD_SLICE;
  const enterEnd = enterStart + CARD_ENTER_LEN;

  const xInput: number[] = [0, enterStart, enterEnd];
  const xOutput: number[] = [0, 0, 0];

  const yInput: number[] = [0, enterStart, enterEnd];
  const yOutput: number[] = [115, 115, 0];

  const rotateInput: number[] = [0, enterStart, enterEnd];
  const rotateOutput: number[] = [item.entryRotate, item.entryRotate, 0];

  const scaleInput: number[] = [0, enterStart, enterEnd];
  const scaleOutput: number[] = [0.96, 0.96, 1];

  const opacityInput: number[] = [0, enterStart, enterStart + 0.02, enterEnd];
  const opacityOutput: number[] = [0, 0, 1, 1];

  for (let next = index + 1; next < total; next++) {
    const nextStart = STACK_START + next * CARD_SLICE;
    const nextEnd = nextStart + CARD_ENTER_LEN;
    const depth = next - index;
    const prevDepth = depth - 1;

    // On first covering card, glide cleanly into organic scattered resting pose;
    // on deeper layers, maintain the scattered peek while subtly deepening scale.
    const prevFactor = prevDepth === 0 ? 0 : 0.82 + Math.min(prevDepth - 1, 4) * 0.045;
    const currFactor = 0.82 + Math.min(depth - 1, 4) * 0.045;

    xInput.push(nextStart, nextEnd);
    xOutput.push(item.restX * prevFactor, item.restX * currFactor);

    yInput.push(nextStart, nextEnd);
    yOutput.push(item.restY * prevFactor, item.restY * currFactor);

    rotateInput.push(nextStart, nextEnd);
    rotateOutput.push(item.restRotate * prevFactor, item.restRotate * currFactor);

    scaleInput.push(nextStart, nextEnd);
    scaleOutput.push(
      Math.max(0.955, 1 - prevDepth * 0.008),
      Math.max(0.955, 1 - depth * 0.008)
    );

    opacityInput.push(nextStart, nextEnd);
    opacityOutput.push(
      Math.max(0.88, 1 - prevDepth * 0.022),
      Math.max(0.88, 1 - depth * 0.022)
    );
  }

  xInput.push(1);
  xOutput.push(xOutput[xOutput.length - 1]);
  yInput.push(1);
  yOutput.push(yOutput[yOutput.length - 1]);
  rotateInput.push(1);
  rotateOutput.push(rotateOutput[rotateOutput.length - 1]);
  scaleInput.push(1);
  scaleOutput.push(scaleOutput[scaleOutput.length - 1]);
  opacityInput.push(1);
  opacityOutput.push(opacityOutput[opacityOutput.length - 1]);

  const x = useTransform(progress, xInput, xOutput);
  const y = useTransform(progress, yInput, yOutput);
  const rotate = useTransform(progress, rotateInput, rotateOutput);
  const scale = useTransform(progress, scaleInput, scaleOutput);
  const opacity = useTransform(progress, opacityInput, opacityOutput);

  return (
    <motion.div
      style={{
        x,
        y,
        rotate,
        scale,
        opacity,
        zIndex: 10 + index,
        background: item.cardBg,
        borderColor: item.borderColor,
        transformOrigin: "center center",
        willChange: "transform, opacity",
      }}
      className="absolute inset-x-0 top-5 rounded-[24px] border overflow-hidden shadow-[0_14px_34px_-14px_rgba(15,23,42,0.11)]"
    >
      <div className="p-6 sm:p-7 flex flex-col justify-between min-h-[256px]">
        <div>
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] ${item.iconBg}`}
              >
                <Icon icon={item.icon} className="h-6 w-6" />
              </span>
              <span className="font-mono text-[11.5px] font-semibold tracking-[0.1em] text-[#64748B] tabular-nums">
                {item.step} / 06
              </span>
            </div>

            <span className="font-mono text-[11.5px] font-medium tracking-[0.04em] text-[#64748B] tabular-nums">
              {item.label}
            </span>
          </div>

          <h3 className="mt-5 text-[22px] sm:text-[24px] font-bold tracking-[-0.02em] leading-[1.2] text-[#171B2A]">
            {item.title}
          </h3>

          <p className="mt-2.5 text-[14.5px] leading-[1.6] text-[#64748B]">
            {item.desc}
          </p>
        </div>

        <div className="mt-6 pt-4 border-t border-[#171B2A]/[0.07] flex items-center justify-between gap-3 font-mono text-[11.5px] tabular-nums">
          <span className="font-medium text-[#64748B]">{item.metaLeft}</span>
          <span className="font-semibold text-[#171B2A]">{item.metaRight}</span>
        </div>
      </div>
    </motion.div>
  );
}

function DesktopCinematicStory() {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const pivotAnchorRef = useRef<HTMLDivElement | null>(null);
  const dockAnchorRef = useRef<HTMLDivElement | null>(null);

  // Measure exact horizontal/vertical vector from right-column Pivot anchor to left-column Dock slot
  // (Updates only on mount & viewport resize — NEVER during scroll!)
  const [dockDelta, setDockDelta] = useState({ x: -560, y: -110 });

  useEffect(() => {
    const measureAnchors = () => {
      const pivotEl = pivotAnchorRef.current;
      const dockEl = dockAnchorRef.current;
      if (!pivotEl || !dockEl) return;
      const pRect = pivotEl.getBoundingClientRect();
      const dRect = dockEl.getBoundingClientRect();
      if (pRect.width <= 0 || dRect.width <= 0) return;

      const dx = dRect.left + dRect.width / 2 - (pRect.left + pRect.width / 2);
      const dy = dRect.top + dRect.height / 2 - (pRect.top + pRect.height / 2);
      setDockDelta({ x: Math.round(dx), y: Math.round(dy) });
    };

    measureAnchors();
    window.addEventListener("resize", measureAnchors);
    return () => window.removeEventListener("resize", measureAnchors);
  }, []);

  const { scrollYProgress } = useScroll({
    target: trackRef,
    offset: ["start start", "end end"],
  });

  // Deliberate, silky spring-scrubbed progress across the 850vh track
  const p = useSpring(scrollYProgress, {
    stiffness: 90,
    damping: 24,
    mass: 0.4,
  });

  // =========================================================================
  // NORMALIZED TIMELINE (0.00 -> 1.00) — PURE GPU `MotionValue`s
  // =========================================================================

  // Top slim progress bar (no text badges above it per instruction)
  const railScaleX = useTransform(p, [0, 1], [0.03, 1]);

  // --- LEFT COLUMN COPY CROSS-FADES ---
  // Stage 1: 0.00 - 0.22 dwell, fade out 0.22 - 0.25
  const act1TextOpacity = useTransform(p, [0, 0.22, 0.25], [1, 1, 0]);
  const act1TextY = useTransform(p, [0, 0.22, 0.25], [0, 0, -22]);

  // Stage 2: fade in 0.25 - 0.28, dwell 0.28 - 0.42, fade out 0.42 - 0.45
  const act2TextOpacity = useTransform(
    p,
    [0.24, 0.28, 0.42, 0.45],
    [0, 1, 1, 0]
  );
  const act2TextY = useTransform(p, [0.24, 0.28, 0.42, 0.45], [22, 0, 0, -22]);

  // Stage 3: fade in 0.45 - 0.49 (after Stage 2 copy clears), dwell 0.49 - 1.00
  const act3TextOpacity = useTransform(p, [0.45, 0.49, 1], [0, 1, 1]);
  const act3TextY = useTransform(p, [0.45, 0.49, 1], [22, 0, 0]);
  const act3PointerEvents = useTransform(p, (v) => (v >= 0.46 ? "auto" : "none"));

  // --- STAGE 1: CENTER-OUT SCATTER (0.00 - 0.08 burst, 0.08 - 0.22 dwell, 0.22 - 0.28 converge) ---
  const scholarOpacity = useTransform(p, [0, 0.22, 0.26], [1, 1, 0]);
  const scholarScale = useTransform(p, [0, 0.05, 0.22, 0.26], [0.94, 1, 1, 0.84]);

  // Card 1 (Top-Left: B.TECH SEM-3 GROUP) — stagger 0.00 -> 0.05
  const waX = useTransform(p, [0.0, 0.05, 0.15, 0.22, 0.27], [0, -172, -182, -172, 0]);
  const waY = useTransform(p, [0.0, 0.05, 0.15, 0.22, 0.27], [0, -138, -146, -138, 0]);
  const waScale = useTransform(p, [0.0, 0.05, 0.22, 0.27], [0.65, 1, 1, 0.6]);
  const waOpacity = useTransform(p, [0.0, 0.025, 0.22, 0.265], [0, 1, 1, 0]);
  const waRot = useTransform(p, [0.0, 0.05, 0.22, 0.27], [0, -3, -3, 0]);
  const waZ = useTransform(p, (v) => (v > 0.035 && v < 0.24 ? 25 : 10));

  // Card 2 (Top-Right: GOOGLE DRIVE) — stagger 0.01 -> 0.06
  const driveX = useTransform(p, [0.01, 0.06, 0.15, 0.22, 0.275], [0, 178, 188, 178, 0]);
  const driveY = useTransform(p, [0.01, 0.06, 0.15, 0.22, 0.275], [0, -130, -138, -130, 0]);
  const driveScale = useTransform(p, [0.01, 0.06, 0.22, 0.275], [0.65, 1, 1, 0.6]);
  const driveOpacity = useTransform(p, [0.01, 0.035, 0.22, 0.27], [0, 1, 1, 0]);
  const driveRot = useTransform(p, [0.01, 0.06, 0.22, 0.275], [0, 2.8, 2.8, 0]);
  const driveZ = useTransform(p, (v) => (v > 0.045 && v < 0.245 ? 25 : 10));

  // Card 3 (Bottom-Left: RANDOM PLAYLIST) — stagger 0.02 -> 0.07
  const ytX = useTransform(p, [0.02, 0.07, 0.15, 0.22, 0.28], [0, -170, -180, -170, 0]);
  const ytY = useTransform(p, [0.02, 0.07, 0.15, 0.22, 0.28], [0, 136, 144, 136, 0]);
  const ytScale = useTransform(p, [0.02, 0.07, 0.22, 0.28], [0.65, 1, 1, 0.6]);
  const ytOpacity = useTransform(p, [0.02, 0.045, 0.22, 0.275], [0, 1, 1, 0]);
  const ytRot = useTransform(p, [0.02, 0.07, 0.22, 0.28], [0, 2.4, 2.4, 0]);
  const ytZ = useTransform(p, (v) => (v > 0.055 && v < 0.25 ? 25 : 10));

  // Card 4 (Bottom-Right: 04 DAYS LEFT) — stagger 0.03 -> 0.08
  const examX = useTransform(p, [0.03, 0.08, 0.15, 0.22, 0.28], [0, 174, 184, 174, 0]);
  const examY = useTransform(p, [0.03, 0.08, 0.15, 0.22, 0.28], [0, 132, 140, 132, 0]);
  const examScale = useTransform(p, [0.03, 0.08, 0.22, 0.28], [0.65, 1, 1, 0.6]);
  const examOpacity = useTransform(p, [0.03, 0.055, 0.22, 0.275], [0, 1, 1, 0]);
  const examRot = useTransform(p, [0.03, 0.08, 0.22, 0.28], [0, -2.8, -2.8, 0]);
  const examZ = useTransform(p, (v) => (v > 0.065 && v < 0.25 ? 25 : 10));

  // --- STAGE 2 -> STAGE 3: PERSISTENT `ENTER QONCEPTO` CARD (0.24 - 1.00, NEVER UNMOUNTS) ---
  const enterCardOpacity = useTransform(p, [0.23, 0.28, 1], [0, 1, 1]);
  const enterCardScale = useTransform(
    p,
    [0.23, 0.28, 0.42, 0.49, 1],
    [0.88, 1, 1, 0.84, 0.84]
  );
  const enterCardX = useTransform(
    p,
    [0, 0.42, 0.49, 1],
    [0, 0, dockDelta.x, dockDelta.x]
  );
  const enterCardY = useTransform(
    p,
    [0, 0.42, 0.49, 1],
    [0, 0, dockDelta.y, dockDelta.y]
  );
  const pivotHaloOpacity = useTransform(p, [0.25, 0.3, 0.41, 0.46], [0, 1, 1, 0]);
  const pivotHaloScale = useTransform(p, [0.25, 0.35, 0.46], [0.75, 1.05, 0.9]);

  // --- STAGE 3 RIGHT HEADER BANNER (0.44 - 0.49 fade in, 0.49 - 1.00 hold) ---
  const bannerOpacity = useTransform(p, [0.44, 0.49, 1], [0, 1, 1]);
  const bannerY = useTransform(p, [0.44, 0.49, 1], [16, 0, 0]);

  return (
    <div ref={trackRef} className="hidden lg:block relative h-[850vh]">
      <div className="sticky top-0 h-screen flex flex-col justify-center overflow-hidden pt-[72px]">
        <div className="max-w-7xl mx-auto px-6 md:px-8 w-full">
          {/* Clean Slim Top Scroll Progress Bar (without the 3 stage badges) */}
          <div className="mb-6 flex justify-center">
            <div className="w-full max-w-sm h-1 rounded-full bg-[#E2E8F0]/80 overflow-hidden">
              <motion.div
                style={{ scaleX: railScaleX, transformOrigin: "left" }}
                className="h-full w-full rounded-full bg-[#5B4DFF]"
              />
            </div>
          </div>

          {/* 12-Column Shared Cinema Stage */}
          <div className="relative grid grid-cols-12 gap-10 items-center min-h-[520px]">
            {/* =========================================================== */}
            {/* LEFT COLUMN (5 cols): Stage 1 / Stage 2 / Stage 3 + Dock    */}
            {/* =========================================================== */}
            <div className="col-span-5 relative min-h-[480px] flex items-center">
              {/* ACT 1 LEFT COPY */}
              <motion.div
                style={{
                  opacity: act1TextOpacity,
                  y: act1TextY,
                  willChange: "transform, opacity",
                }}
                className="absolute inset-x-0 pointer-events-none"
              >
                <p className="font-mono text-[11.5px] font-semibold uppercase tracking-[0.12em] text-[#64748B]">
                  01 · The MAKAUT Reality
                </p>
                <h2 className="mt-3 text-[36px] xl:text-[40px] font-extrabold tracking-[-0.025em] leading-[1.1] text-[#171B2A]">
                  Every semester starts like a{" "}
                  <span className="text-[#F5276F]">vagabond hunt.</span>
                </h2>
                <p className="mt-4 text-[15.5px] leading-[1.65] text-[#64748B]">
                  From day one, MAKAUT B.Tech students end up roaming across
                  random WhatsApp communities, old library books, expired Google Drive links, and
                  endless mismatched YouTube playlists—only to face
                  disappointment when exams arrive.
                </p>
                <p className="mt-5 font-mono text-[12px] font-medium text-[#64748B]">
                  Scroll down to see the shift ↓
                </p>
              </motion.div>

              {/* ACT 2 LEFT COPY */}
              <motion.div
                style={{
                  opacity: act2TextOpacity,
                  y: act2TextY,
                  willChange: "transform, opacity",
                }}
                className="absolute inset-x-0 pointer-events-none"
              >
                <p className="font-mono text-[11.5px] font-semibold uppercase tracking-[0.12em] text-[#5B4DFF]">
                  02 · The Turning Point
                </p>
                <h2 className="mt-3 text-[36px] xl:text-[40px] font-extrabold tracking-[-0.025em] leading-[1.1] text-[#171B2A]">
                  No more trusting random links. Study from{" "}
                  <span className="relative inline-block">
                    <span
                      aria-hidden="true"
                      className="absolute -inset-x-1.5 bottom-1 h-[0.38em] -rotate-1 rounded-full bg-[#D9F99D] -z-10"
                    />
                    real professors.
                  </span>
                </h2>
                <p className="mt-4 text-[15.5px] leading-[1.65] text-[#64748B]">
                  Qoncepto replaces scattered hostel PDFs and guesswork with one
                  structured, university-aligned workspace crafted by senior
                  faculty.
                </p>
              </motion.div>

              {/* ACT 3 LEFT COLUMN: Reserved Dock Slot + Ecosystem Copy + CTA */}
              <div className="w-full flex flex-col justify-center">
                {/* Invisible Dock Anchor where persistent `Enter Qoncepto` card lands at scale 0.84 */}
                <div
                  ref={dockAnchorRef}
                  aria-hidden="true"
                  className="w-[290px] h-[178px] mb-5 shrink-0"
                />

                <motion.div
                  style={{
                    opacity: act3TextOpacity,
                    y: act3TextY,
                    pointerEvents: act3PointerEvents,
                    willChange: "transform, opacity",
                  }}
                >
                  <p className="font-mono text-[11.5px] font-semibold uppercase tracking-[0.12em] text-[#5B4DFF]">
                    03 · The Qoncepto Ecosystem
                  </p>
                  <h2 className="mt-2.5 text-[30px] xl:text-[34px] font-extrabold tracking-[-0.025em] leading-[1.12] text-[#171B2A]">
                    Free notes, quality lectures, PPTs &amp; graded mocks—one
                    affordable desk.
                  </h2>
                  <p className="mt-3 text-[14.5px] leading-[1.6] text-[#64748B]">
                    Every chapter’s{" "}
                    <strong className="font-semibold text-[#171B2A]">
                      first video lecture is free
                    </strong>{" "}
                    on both Qoncepto and YouTube—so you experience content
                    clarity before spending a rupee.
                  </p>

                  <div className="mt-5">
                    <Link
                      href="/sign-up"
                      className="group inline-flex items-center gap-3 pl-5 pr-2 py-2 rounded-full bg-[#171B2A] hover:bg-[#5B4DFF] text-white text-[14px] font-semibold transition-colors shadow-[0_8px_22px_-6px_rgba(23,27,42,0.28)]"
                    >
                      <span>Try Free Notes &amp; 1st Lectures</span>
                      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white text-[#171B2A] transition-transform group-hover:translate-x-0.5">
                        <ArrowRight className="h-3.5 w-3.5" />
                      </span>
                    </Link>
                  </div>
                </motion.div>
              </div>
            </div>

            {/* =========================================================== */}
            {/* RIGHT COLUMN (7 cols): Stage 1 Scatter / Stage 2 Pivot /    */}
            {/* Stage 3 6-Card Physical Stacking Deck                       */}
            {/* =========================================================== */}
            <div className="col-span-7 relative h-[500px] flex items-center justify-center">
              {/* --- STAGE 1: CENTER ANCHOR + 4 CENTER-OUT SCATTER CARDS --- */}
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                {/* Center Scholar Card (`z-20`) */}
                <motion.div
                  style={{
                    opacity: scholarOpacity,
                    scale: scholarScale,
                    zIndex: 20,
                    willChange: "transform, opacity",
                  }}
                  className="relative rounded-[28px] bg-white border border-[#E2E8F0] p-6 shadow-[0_16px_44px_-14px_rgba(15,23,42,0.10)] flex flex-col items-center"
                >
                  <VagabondScholarSvg className="w-44 h-40" />
                  <span className="mt-1 font-mono text-[11px] font-semibold text-[#64748B]">
                    14 OPEN TABS · STILL CONFUSED
                  </span>
                </motion.div>

                {/* Issue Card 1 — Top-Left (WhatsApp Group) */}
                <motion.div
                  style={{
                    x: waX,
                    y: waY,
                    scale: waScale,
                    opacity: waOpacity,
                    rotate: waRot,
                    zIndex: waZ,
                    willChange: "transform, opacity",
                  }}
                  className="absolute w-[252px] rounded-[18px] bg-white border border-[#E2E8F0] p-3.5 shadow-[0_12px_30px_-10px_rgba(15,23,42,0.13)]"
                >
                  <div className="flex items-center justify-between text-[10.5px] font-mono font-semibold text-[#10B981]">
                    <span className="inline-flex items-center gap-1.5">
                      <Icon
                        icon="solar:chat-round-dots-bold-duotone"
                        className="h-4 w-4"
                      />
                      B.TECH SEM-3 GROUP
                    </span>
                    <span className="text-[#94A3B8]">02:14 AM</span>
                  </div>
                  <p className="mt-1.5 text-[12.5px] leading-snug text-[#171B2A] font-medium">
                    “Bro anyone has Unit 3 Maxwell notes? That Drive link
                    expired again…”
                  </p>
                </motion.div>

                {/* Issue Card 2 — Top-Right (Google Drive Expired) */}
                <motion.div
                  style={{
                    x: driveX,
                    y: driveY,
                    scale: driveScale,
                    opacity: driveOpacity,
                    rotate: driveRot,
                    zIndex: driveZ,
                    willChange: "transform, opacity",
                  }}
                  className="absolute w-[240px] rounded-[18px] bg-white border border-rose-200/80 p-3.5 shadow-[0_12px_30px_-10px_rgba(15,23,42,0.12)]"
                >
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 font-mono text-[10.5px] font-semibold text-rose-600">
                      <Icon
                        icon="solar:folder-error-bold-duotone"
                        className="h-4 w-4"
                      />
                      GOOGLE DRIVE
                    </span>
                    <span className="font-mono text-[10px] font-semibold text-rose-600">
                      404 EXPIRED
                    </span>
                  </div>
                  <p className="mt-1.5 font-mono text-[12px] font-semibold text-[#171B2A] truncate">
                    IMG_Hostel_Scan_v3.pdf
                  </p>
                  <p className="mt-0.5 text-[11.5px] text-[#64748B]">
                    Blurry pages · missing steps
                  </p>
                </motion.div>

                {/* Issue Card 3 — Bottom-Left (Random Playlist) */}
                <motion.div
                  style={{
                    x: ytX,
                    y: ytY,
                    scale: ytScale,
                    opacity: ytOpacity,
                    rotate: ytRot,
                    zIndex: ytZ,
                    willChange: "transform, opacity",
                  }}
                  className="absolute w-[250px] rounded-[18px] bg-white border border-[#E2E8F0] p-3.5 shadow-[0_12px_30px_-10px_rgba(15,23,42,0.12)]"
                >
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 font-mono text-[10.5px] font-semibold text-[#64748B]">
                      <Icon
                        icon="solar:play-stream-bold-duotone"
                        className="h-4 w-4 text-rose-500"
                      />
                      RANDOM PLAYLIST
                    </span>
                    <span className="font-mono text-[10px] font-semibold text-[#D97706]">
                      48 VIDEOS
                    </span>
                  </div>
                  <p className="mt-1.5 text-[12.5px] font-semibold text-[#171B2A]">
                    Not aligned with BS-PH101
                  </p>
                  <p className="mt-0.5 text-[11.5px] text-[#64748B]">
                    Hours of out-of-syllabus fluff
                  </p>
                </motion.div>

                {/* Issue Card 4 — Bottom-Right (Countdown Stress Pill) */}
                <motion.div
                  style={{
                    x: examX,
                    y: examY,
                    scale: examScale,
                    opacity: examOpacity,
                    rotate: examRot,
                    zIndex: examZ,
                    willChange: "transform, opacity",
                  }}
                  className="absolute rounded-full bg-[#FBCFE8] text-[#500724] border border-[#500724]/10 px-4 py-2 shadow-[0_12px_26px_-8px_rgba(80,7,36,0.18)] flex items-center gap-2 whitespace-nowrap"
                >
                  <Icon
                    icon="solar:danger-triangle-bold-duotone"
                    className="h-4 w-4"
                  />
                  <span className="font-mono text-[11.5px] font-semibold tabular-nums">
                    04 DAYS LEFT · ZERO CLARITY
                  </span>
                </motion.div>
              </div>

              {/* --- STAGE 2 PIVOT ANCHOR + PERSISTENT `ENTER QONCEPTO` CARD --- */}
              <div
                ref={pivotAnchorRef}
                className="relative z-30 w-[340px] h-[212px] flex items-center justify-center pointer-events-none"
              >
                {/* Concentric soft pastel halo (only visible during Stage 2 dwell) */}
                <motion.div
                  style={{
                    opacity: pivotHaloOpacity,
                    scale: pivotHaloScale,
                    willChange: "transform, opacity",
                  }}
                  className="absolute h-80 w-80 rounded-full border border-[#5B4DFF]/15 bg-[#EEF2FF]/55"
                />

                {/* Persistent `Enter Qoncepto` Card — continuously docks from Right -> Left */}
                <motion.div
                  style={{
                    opacity: enterCardOpacity,
                    scale: enterCardScale,
                    x: enterCardX,
                    y: enterCardY,
                    willChange: "transform, opacity",
                  }}
                  className="relative w-[340px] rounded-[26px] bg-white border border-[#E2E8F0] px-7 py-6 shadow-[0_20px_50px_-14px_rgba(15,23,42,0.10)] flex flex-col items-center text-center"
                >
                  <LogoImage size="md" />
                  <p className="mt-3 text-[21px] font-extrabold tracking-[-0.025em] text-[#171B2A]">
                    Enter Qoncepto
                  </p>
                  <p className="mt-0.5 font-mono text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[#5B4DFF]">
                    Syllabus To Mastery
                  </p>
                  <p className="mt-3.5 pt-3 border-t border-[#E2E8F0]/80 w-full font-mono text-[11px] font-medium tracking-[0.04em] text-[#64748B]">
                    Chaos resolved · Structured-wise
                  </p>
                </motion.div>
              </div>

              {/* --- STAGE 3: HEADER BANNER + 6-CARD SCATTERED STACKING DECK --- */}
              <div className="absolute inset-0 flex flex-col justify-center">
                {/* Top Professor Banner */}
                <motion.div
                  style={{
                    opacity: bannerOpacity,
                    y: bannerY,
                    willChange: "transform, opacity",
                  }}
                  className="mb-3 rounded-[20px] bg-white border border-[#E2E8F0] px-5 py-3 shadow-[0_4px_20px_-6px_rgba(15,23,42,0.06)] flex items-center gap-3.5"
                >
                  <CalmMasteryScholarSvg className="w-12 h-12 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-[14.5px] font-bold text-[#171B2A] truncate">
                      Guided by Experienced Faculties — Not Random Links
                    </p>
                    <p className="text-[12px] text-[#64748B] truncate">
                      Free exam notes · 1st lecture of every chapter free on
                      Qoncepto &amp; YouTube
                    </p>
                  </div>
                </motion.div>

                {/* 6-Card Realistic Scattered Stacking Deck Container */}
                <div className="relative w-full h-[332px]">
                  {SOLUTION_PILLARS.map((item, idx) => (
                    <StackedEcosystemCard
                      key={item.id}
                      item={item}
                      index={idx}
                      progress={p}
                    />
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

const MOBILE_CHAOS_CHIPS = [
  {
    id: "wa",
    meta: "WHATSAPP · 02:14 AM",
    metaColor: "text-[#10B981]",
    body: "“Unit 3 link expired again…”",
    cardClass: "bg-[#FAF8FF] border-[#E2E8F0]",
    fromX: 20,
    fromY: 16,
    restRot: -1.4,
    enterAt: 0.005,
    exitAt: 0.18,
  },
  {
    id: "drive",
    meta: "DRIVE · 404 EXPIRED",
    metaColor: "text-rose-600",
    body: "Hostel_Scan_v3.pdf",
    cardClass: "bg-[#FAF8FF] border-[#E2E8F0]",
    fromX: -20,
    fromY: 16,
    restRot: 1.4,
    enterAt: 0.032,
    exitAt: 0.186,
  },
  {
    id: "yt",
    meta: "PLAYLIST · 48 VIDEOS",
    metaColor: "text-[#D97706]",
    body: "Not aligned to syllabus",
    cardClass: "bg-[#FAF8FF] border-[#E2E8F0]",
    fromX: 20,
    fromY: -14,
    restRot: 1.1,
    enterAt: 0.06,
    exitAt: 0.192,
  },
  {
    id: "exam",
    meta: "04 DAYS LEFT",
    metaColor: "text-rose-700",
    body: "14 tabs · Zero clarity",
    cardClass: "bg-[#FDF2F6] border-rose-200/70",
    fromX: -20,
    fromY: -14,
    restRot: -1.2,
    enterAt: 0.088,
    exitAt: 0.198,
  },
] as const;

function MobileChaosChip({
  chip,
  progress,
}: {
  chip: (typeof MOBILE_CHAOS_CHIPS)[number];
  progress: MotionValue<number>;
}) {
  const enterEnd = chip.enterAt + 0.04;
  const exitEnd = chip.exitAt + 0.045;
  const stops = [0, chip.enterAt, enterEnd, chip.exitAt, exitEnd];

  const opacity = useTransform(progress, stops, [0, 0, 1, 1, 0]);
  const scale = useTransform(progress, stops, [0.84, 0.84, 1, 1, 0.84]);
  const x = useTransform(progress, stops, [chip.fromX, chip.fromX, 0, 0, chip.fromX]);
  const y = useTransform(progress, stops, [chip.fromY, chip.fromY, 0, 0, chip.fromY]);
  const rotate = useTransform(progress, stops, [0, 0, chip.restRot, chip.restRot, 0]);

  return (
    <motion.div
      style={{ x, y, scale, rotate, opacity, willChange: "transform, opacity" }}
      className={`rounded-[12px] border p-2.5 shadow-[0_4px_14px_-6px_rgba(15,23,42,0.08)] ${chip.cardClass}`}
    >
      <p className={`font-mono text-[9.5px] font-semibold ${chip.metaColor}`}>
        {chip.meta}
      </p>
      <p className="mt-0.5 text-[11.5px] font-semibold text-[#171B2A] leading-snug">
        {chip.body}
      </p>
    </motion.div>
  );
}

/**
 * Phone-native sticky scroll choreography (`< 1024px`):
 *  - 0.00 -> 0.24: Problem statement container centered on screen
 *  - 0.24 -> 0.43: Simple fade-in of `Enter Qoncepto` with centered Qoncepto logo
 *  - 0.43 -> 0.51: ONLY the Qoncepto logo glides smoothly to the left side of the screen
 *  - 0.51 -> 0.93: All 6 creamy-gradient ecosystem cards glide smoothly from right to left
 *  - 0.93 -> 1.00: Brief settle hold, then releases seamlessly into normal vertical scroll
 */
function MobileStickyCinematicStory() {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const logoOriginRef = useRef<HTMLDivElement | null>(null);
  const logoDockRef = useRef<HTMLDivElement | null>(null);
  const railViewportRef = useRef<HTMLDivElement | null>(null);
  const railTrackRef = useRef<HTMLDivElement | null>(null);

  const [logoDelta, setLogoDelta] = useState({ x: -120, y: -150 });
  const [maxTravelX, setMaxTravelX] = useState(1450);

  useEffect(() => {
    const measure = () => {
      const originEl = logoOriginRef.current;
      const dockEl = logoDockRef.current;
      if (originEl && dockEl) {
        const oRect = originEl.getBoundingClientRect();
        const dRect = dockEl.getBoundingClientRect();
        if (oRect.width > 0 && dRect.width > 0) {
          setLogoDelta({
            x: Math.round(dRect.left + dRect.width / 2 - (oRect.left + oRect.width / 2)),
            y: Math.round(dRect.top + dRect.height / 2 - (oRect.top + oRect.height / 2)),
          });
        }
      }

      const vpEl = railViewportRef.current;
      const trackEl = railTrackRef.current;
      if (vpEl && trackEl) {
        const travel = Math.max(0, trackEl.scrollWidth - vpEl.clientWidth);
        if (travel > 0) {
          setMaxTravelX(Math.round(travel));
        }
      }
    };

    measure();
    const rafId = window.requestAnimationFrame(measure);
    window.addEventListener("resize", measure);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", measure);
    };
  }, []);

  const { scrollYProgress } = useScroll({
    target: trackRef,
    offset: ["start start", "end end"],
  });

  const p = useSpring(scrollYProgress, {
    stiffness: 110,
    damping: 25,
    mass: 0.35,
  });

  // Top progress rail
  const topBarScaleX = useTransform(p, [0, 1], [0.04, 1]);

  // Beat 1: Problem statement container + scholar micro-motion (0.00 -> 0.24)
  const problemOpacity = useTransform(p, [0, 0.19, 0.24], [1, 1, 0]);
  const problemY = useTransform(p, [0, 0.19, 0.24], [0, 0, -22]);
  const problemScale = useTransform(p, [0, 0.19, 0.24], [1, 1, 0.96]);
  const mobileScholarScale = useTransform(p, [0, 0.06, 0.13, 0.19, 0.24], [0.96, 1.04, 1, 1, 0.86]);
  const mobileScholarRot = useTransform(p, [0, 0.05, 0.1, 0.15, 0.2], [0, -2.5, 2.2, -1.5, 0]);
  const scrollHintOpacity = useTransform(p, [0, 0.08, 0.14], [1, 1, 0]);

  // Beat 2 -> Beat 3: Persistent Qoncepto Logo (fades in centered, then glides ONLY logo to left)
  const logoOpacity = useTransform(p, [0.23, 0.29, 1], [0, 1, 1]);
  const logoScale = useTransform(p, [0.23, 0.29, 0.42, 0.5, 1], [0.85, 1.15, 1.15, 0.88, 0.88]);
  const logoX = useTransform(p, [0, 0.42, 0.5, 1], [0, 0, logoDelta.x, logoDelta.x]);
  const logoY = useTransform(p, [0, 0.42, 0.5, 1], [0, 0, logoDelta.y, logoDelta.y]);

  // Beat 2: Enter Qoncepto card & text (simple fade-in, then fade-out as ONLY the logo glides left)
  const pivotTextOpacity = useTransform(p, [0.24, 0.3, 0.39, 0.44], [0, 1, 1, 0]);
  const pivotTextY = useTransform(p, [0.24, 0.3, 0.39, 0.44], [12, 0, 0, -8]);
  const pivotCardScale = useTransform(p, [0.24, 0.3, 0.39, 0.44], [0.96, 1, 1, 0.96]);

  // Beat 3: Left-docked header + 6 cards gliding right -> left (0.47 -> 0.93)
  const stage3Opacity = useTransform(p, [0.46, 0.51, 1], [0, 1, 1]);
  const stage3Y = useTransform(p, [0.46, 0.51, 1], [16, 0, 0]);
  const stage3PointerEvents = useTransform(p, (v) => (v >= 0.48 ? "auto" : "none"));

  // Horizontal right-to-left card rail translation
  const cardsX = useTransform(p, [0, 0.51, 0.93, 1], [0, 0, -maxTravelX, -maxTravelX]);
  const railProgressScaleX = useTransform(p, [0.51, 0.93], [1 / SOLUTION_PILLARS.length, 1]);

  return (
    <div ref={trackRef} className="lg:hidden relative h-[540vh]">
      <div className="sticky top-0 h-[100svh] flex flex-col justify-center overflow-hidden pt-[68px] pb-4">
        {/* Slim synced top progress rail */}
        <div className="px-6 mb-4 flex justify-center shrink-0">
          <div className="w-full max-w-[180px] h-1 rounded-full bg-[#E2E8F0]/80 overflow-hidden">
            <motion.div
              style={{ scaleX: topBarScaleX, transformOrigin: "left" }}
              className="h-full w-full rounded-full bg-[#5B4DFF]"
            />
          </div>
        </div>

        {/* Shared Phone Cinema Stage */}
        <div className="relative flex-1 w-full max-w-md mx-auto flex items-center justify-center">
          {/* ===================================================== */}
          {/* BEAT 1: Problem Statement Container                   */}
          {/* ===================================================== */}
          <motion.div
            style={{
              opacity: problemOpacity,
              y: problemY,
              scale: problemScale,
              willChange: "transform, opacity",
            }}
            className="absolute inset-x-5 pointer-events-none"
          >
            <div className="rounded-[24px] bg-white border border-[#E2E8F0] p-5 shadow-[0_12px_34px_-12px_rgba(15,23,42,0.09)]">
              <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[#64748B]">
                01 · The MAKAUT Reality
              </p>
              <h2 className="mt-1.5 text-[23px] font-extrabold tracking-[-0.025em] leading-[1.15] text-[#171B2A]">
                Every semester starts like a{" "}
                <span className="text-[#F5276F]">vagabond hunt.</span>
              </h2>
              <p className="mt-2 text-[13.5px] leading-[1.55] text-[#64748B]">
                Roaming across WhatsApp groups, old library books, expired Drive
                links, and mismatched playlists leaves zero clarity before exams.
              </p>

              <motion.div
                style={{
                  scale: mobileScholarScale,
                  rotate: mobileScholarRot,
                  willChange: "transform",
                }}
                className="mt-3.5 flex justify-center"
              >
                <VagabondScholarSvg className="w-28 h-24" />
              </motion.div>

              {/* Scroll-Animated Staggered 2x2 Struggle Snapshots */}
              <div className="mt-3 grid grid-cols-2 gap-2">
                {MOBILE_CHAOS_CHIPS.map((chip) => (
                  <MobileChaosChip key={chip.id} chip={chip} progress={p} />
                ))}
              </div>

              <motion.p
                style={{ opacity: scrollHintOpacity }}
                animate={{ y: [0, 3, 0] }}
                transition={{ duration: 2.2, repeat: Infinity, ease: "easeInOut" }}
                className="mt-3.5 text-center font-mono text-[10.5px] font-medium text-[#64748B]"
              >
                Scroll down ↓
              </motion.p>
            </div>
          </motion.div>

          {/* ===================================================== */}
          {/* BEAT 2: Enter Qoncepto Card + Persistent Gliding Logo */}
          {/* ===================================================== */}
          <div className="absolute inset-0 flex flex-col items-center justify-center px-5 pointer-events-none">
            <div className="relative w-full max-w-[330px] px-6 py-7 flex flex-col items-center text-center">
              {/* Clean Elevated Card Surface (fades out before ONLY the logo glides left) */}
              <motion.div
                aria-hidden="true"
                style={{
                  opacity: pivotTextOpacity,
                  scale: pivotCardScale,
                  willChange: "transform, opacity",
                }}
                className="absolute inset-0 rounded-[26px] bg-white border border-[#E2E8F0] shadow-[0_18px_46px_-16px_rgba(15,23,42,0.10)]"
              />

              <motion.p
                style={{
                  opacity: pivotTextOpacity,
                  y: pivotTextY,
                  willChange: "transform, opacity",
                }}
                className="relative z-20 font-mono text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[#5B4DFF]"
              >
                02 · The Turning Point
              </motion.p>

              {/* Persistent Qoncepto Logo Pedestal (ONLY the logo glides to the left for Beat 3) */}
              <div
                ref={logoOriginRef}
                className="relative z-30 mt-4 flex h-16 w-16 items-center justify-center"
              >
                <motion.div
                  aria-hidden="true"
                  style={{ opacity: pivotTextOpacity, willChange: "opacity" }}
                  className="absolute inset-0 rounded-[20px] bg-[#FAF8FF] border border-[#E2E8F0]"
                />
                <motion.div
                  style={{
                    opacity: logoOpacity,
                    scale: logoScale,
                    x: logoX,
                    y: logoY,
                    willChange: "transform, opacity",
                  }}
                  className="relative z-10"
                >
                  <LogoImage size="md" />
                </motion.div>
              </div>

              {/* Centered Enter Qoncepto Copy */}
              <motion.div
                style={{
                  opacity: pivotTextOpacity,
                  y: pivotTextY,
                  willChange: "transform, opacity",
                }}
                className="relative z-20 mt-4"
              >
                <h2 className="text-[25px] font-extrabold tracking-[-0.025em] leading-[1.12] text-[#171B2A]">
                  Enter Qoncepto
                </h2>
                <p className="mt-1 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#5B4DFF]">
                  Syllabus To Mastery
                </p>
                <div className="mx-auto my-4 h-px w-10 bg-[#E2E8F0]" />
                <p className="text-[13.5px] leading-[1.6] text-[#64748B]">
                  No more trusting random links. Study directly from experienced
                  faculties in one calm workspace.
                </p>
              </motion.div>
            </div>
          </div>

          {/* ===================================================== */}
          {/* BEAT 3: Left-Docked Logo + 6 Cards Gliding Right->Left */}
          {/* ===================================================== */}
          <div className="absolute inset-0 flex flex-col justify-center">
            {/* Header Row with Reserved Left Slot for the Glided Qoncepto Logo */}
            <div className="px-5 flex items-center gap-3.5 mb-5">
              {/* Invisible landing target where the persistent Qoncepto logo docks */}
              <div
                ref={logoDockRef}
                aria-hidden="true"
                className="h-11 w-11 shrink-0 rounded-[14px]"
              />

              <motion.div
                style={{
                  opacity: stage3Opacity,
                  y: stage3Y,
                  willChange: "transform, opacity",
                }}
                className="min-w-0"
              >
                <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[#5B4DFF]">
                  03 · The Qoncepto Ecosystem
                </p>
                <h2 className="mt-0.5 text-[20px] font-extrabold tracking-[-0.02em] leading-[1.18] text-[#171B2A]">
                  Guided by Experienced Faculties
                </h2>
              </motion.div>
            </div>

            {/* Horizontal Right-to-Left Gliding 6-Card Rail */}
            <motion.div
              ref={railViewportRef}
              style={{
                opacity: stage3Opacity,
                y: stage3Y,
                pointerEvents: stage3PointerEvents,
                willChange: "transform, opacity",
              }}
              className="w-full overflow-hidden"
            >
              <motion.div
                ref={railTrackRef}
                style={{ x: cardsX, willChange: "transform" }}
                className="flex gap-3.5 px-5 w-max"
              >
                {SOLUTION_PILLARS.map((item) => (
                  <div
                    key={item.id}
                    style={{
                      background: item.cardBg,
                      borderColor: item.borderColor,
                    }}
                    className="w-[calc(100vw-48px)] max-w-[340px] shrink-0 rounded-[22px] border p-5 shadow-[0_12px_30px_-14px_rgba(15,23,42,0.11)] flex flex-col justify-between min-h-[228px]"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <span
                            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-[13px] ${item.iconBg}`}
                          >
                            <Icon icon={item.icon} className="h-5 w-5" />
                          </span>
                          <span className="font-mono text-[11px] font-semibold text-[#64748B] tabular-nums">
                            {item.step} / 06
                          </span>
                        </div>
                        <span className="font-mono text-[10.5px] font-medium text-[#64748B] tabular-nums">
                          {item.label}
                        </span>
                      </div>

                      <h3 className="mt-4 text-[19px] font-bold tracking-[-0.02em] text-[#171B2A]">
                        {item.title}
                      </h3>
                      <p className="mt-1.5 text-[13.5px] leading-[1.58] text-[#64748B]">
                        {item.desc}
                      </p>
                    </div>

                    <div className="mt-4 pt-3 border-t border-[#171B2A]/[0.07] flex items-center justify-between gap-2 font-mono text-[10.5px] tabular-nums">
                      <span className="text-[#64748B] truncate">{item.metaLeft}</span>
                      <span className="font-semibold text-[#171B2A] shrink-0">
                        {item.metaRight}
                      </span>
                    </div>
                  </div>
                ))}
              </motion.div>
            </motion.div>

            {/* Bottom Rail Progress + Compact Action CTA */}
            <motion.div
              style={{
                opacity: stage3Opacity,
                pointerEvents: stage3PointerEvents,
                willChange: "opacity",
              }}
              className="mt-5 px-5 flex items-center justify-between gap-4"
            >
              <div className="flex-1 max-w-[120px] h-1 rounded-full bg-[#E2E8F0] overflow-hidden">
                <motion.div
                  style={{ scaleX: railProgressScaleX, transformOrigin: "left" }}
                  className="h-full w-full rounded-full bg-[#5B4DFF]"
                />
              </div>

              <Link
                href="/sign-up"
                className="group inline-flex items-center gap-2 pl-4 pr-1.5 py-1.5 rounded-full bg-[#171B2A] hover:bg-[#5B4DFF] text-white text-[12.5px] font-semibold transition-colors shadow-[0_8px_20px_-6px_rgba(23,27,42,0.25)] whitespace-nowrap"
              >
                <span>Try Free Notes</span>
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white text-[#171B2A]">
                  <ArrowRight className="h-3 w-3" />
                </span>
              </Link>
            </motion.div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Accessible reduced-motion fallback only when user explicitly disables animations */
function ReducedMotionStory() {
  return (
    <div className="py-16">
      <div className="max-w-3xl mx-auto px-5 space-y-6">
        <div className="rounded-[22px] bg-white border border-[#E2E8F0] p-6">
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-[#64748B]">
            01 · The MAKAUT Reality
          </p>
          <h2 className="mt-2 text-[26px] font-extrabold text-[#171B2A]">
            Every semester starts like a vagabond hunt.
          </h2>
          <p className="mt-2 text-[14.5px] text-[#64748B]">
            Roaming across WhatsApp groups, old library books, expired Google Drive
            folders, and mismatched playlists leaves students exhausted before exams.
          </p>
        </div>

        <div className="rounded-[22px] bg-white border border-[#E2E8F0] p-6 flex items-center gap-4">
          <LogoImage size="sm" />
          <div>
            <p className="text-[19px] font-extrabold text-[#171B2A]">Enter Qoncepto</p>
            <p className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-[#5B4DFF]">
              Syllabus To Mastery · Professor-led
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          {SOLUTION_PILLARS.map((item) => (
            <div
              key={item.id}
              style={{ background: item.cardBg, borderColor: item.borderColor }}
              className="rounded-[20px] border p-5"
            >
              <p className="font-mono text-[11px] font-semibold text-[#64748B]">
                {item.step} / 06 · {item.label}
              </p>
              <h3 className="mt-2 text-[17px] font-bold text-[#171B2A]">{item.title}</h3>
              <p className="mt-1 text-[13.5px] text-[#64748B]">{item.desc}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function StorytellingSection() {
  const prefersReducedMotion = useReducedMotion();

  return (
    <section
      id="student-story"
      aria-label="From scattered semester chaos to Qoncepto mastery"
      className="relative"
    >
      {prefersReducedMotion ? (
        <ReducedMotionStory />
      ) : (
        <>
          {/* DESKTOP 850vh STICKY SCROLLYTELLING STAGE (Unchanged) */}
          <DesktopCinematicStory />

          {/* MOBILE (< 1024px) STICKY SCROLL CHOREOGRAPHY */}
          <MobileStickyCinematicStory />
        </>
      )}
    </section>
  );
}