"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import useEmblaCarousel from "embla-carousel-react";
import { motion, useReducedMotion, type PanInfo } from "motion/react";
import { Icon } from "@iconify/react";
import { ArrowLeft, ArrowRight } from "lucide-react";

const SPRING = { type: "spring" as const, stiffness: 300, damping: 25 };
const SHUFFLE_SPRING = { type: "spring" as const, stiffness: 280, damping: 26 };

const ADVANTAGE_CARDS = [
  {
    id: 0,
    index: "01",
    tag: "SYLLABUS FIDELITY",
    icon: "solar:verified-check-bold-duotone",
    iconBg: "bg-[#EEF2FF] text-[#5B4DFF]",
    pillBg: "bg-[#EEF2FF] text-[#5B4DFF]",
    pillLabel: "1:1 AICTE / University Mapping",
    title: "Built clause-by-clause around your official subject code.",
    body: "Generic YouTube playlists skip university-specific derivations and notation conventions. Every chapter inside Qoncepto mirrors the exact University module sequence examiners grade against.",
    metaLeft: "BS-PH101 · ES-CS201 · PCC-CS301",
    metaRight: "0 obsolete units",
  },
  {
    id: 1,
    index: "02",
    tag: "DERIVATION CLARITY",
    icon: "solar:pen-new-square-bold-duotone",
    iconBg: "bg-[#D9F99D] text-[#1A2E05]",
    pillBg: "bg-[#D9F99D] text-[#1A2E05]",
    pillLabel: "Zero Missed Derivation Steps",
    title: "Readable, typeset derivations—never blurry hostel scans.",
    body: "Stop zooming into crooked WhatsApp photos at 2 AM. Every formula sheet, schematic diagram, and mathematical proof is cleanly structured for real understanding.",
    metaLeft: "Vector clarity · Step proofs",
    metaRight: "p. 01 → p. 24",
  },
  {
    id: 2,
    index: "03",
    tag: "FLOATING PIP LECTURES",
    icon: "solar:clapperboard-play-bold-duotone",
    iconBg: "bg-[#FBCFE8] text-[#500724]",
    pillBg: "bg-[#FBCFE8] text-[#500724]",
    pillLabel: "Watch While Reading Notes",
    title: "Pop out any lecture to a screen corner while you revise.",
    body: "Our distraction-free video player supports precision skips, variable speed, and resizable edge-snapping Picture-in-Picture so lectures follow you across chapter notes.",
    metaLeft: "0.5x → 2.0x · ±5s skip",
    metaRight: "14:22 avg unit",
  },
  {
    id: 3,
    index: "04",
    tag: "EXAM WEIGHTAGE",
    icon: "solar:chart-2-bold-duotone",
    iconBg: "bg-[#FFE885] text-[#7A5900]",
    pillBg: "bg-[#FFE885] text-[#7A5900]",
    pillLabel: "10-Year Pattern Matrix",
    title: "Know which topics carry 15 marks before exam week begins.",
    body: "Instead of treating every sub-clause equally, Qoncepto tags high-frequency past paper questions right inside each unit so your revision hours go where marks actually live.",
    metaLeft: "2016–2025 MAKAUT papers",
    metaRight: "High-yield tagged",
  },
] as const;

// Visual geometry for each depth slot in the 4-card physical stack (0 = front, 3 = very back)
const STACK_SLOTS = [
  {
    x: 0,
    y: 0,
    rotate: 0,
    scale: 1,
    zIndex: 40,
    bg: "#FFFFFF",
    borderColor: "#E2E8F0",
  },
  {
    x: -6,
    y: 10,
    rotate: -4,
    scale: 0.965,
    zIndex: 30,
    bg: "#E0E7FF",
    borderColor: "rgba(91, 77, 255, 0.16)",
  },
  {
    x: 8,
    y: 18,
    rotate: 3,
    scale: 0.935,
    zIndex: 20,
    bg: "#FBCFE8",
    borderColor: "rgba(80, 7, 36, 0.12)",
  },
  {
    x: 0,
    y: 24,
    rotate: -2,
    scale: 0.905,
    zIndex: 10,
    bg: "#D9F99D",
    borderColor: "rgba(26, 46, 5, 0.12)",
  },
] as const;

type ShuffleFlight = {
  cardId: number;
  direction: "next" | "prev";
} | null;

const SHUFFLE_SWAP_MS = 175;

/**
 * Lightweight, 60fps phone-native Embla swipe deck for `< 1024px` viewports.
 * Uses pure native touch physics (zero color-interpolation repaints or layout
 * clipping) with thumb-aligned controls centered directly below the cards.
 */
function MobileAdvantagesDeck() {
  const [selected, setSelected] = useState(0);
  const [emblaRef, emblaApi] = useEmblaCarousel({
    align: "center",
    loop: true,
  });

  useEffect(() => {
    if (!emblaApi) return;
    const onSelect = () => setSelected(emblaApi.selectedScrollSnap());
    onSelect();
    emblaApi.on("select", onSelect);
    return () => {
      emblaApi.off("select", onSelect);
    };
  }, [emblaApi]);

  const prev = useCallback(() => emblaApi?.scrollPrev(), [emblaApi]);
  const next = useCallback(() => emblaApi?.scrollNext(), [emblaApi]);

  return (
    <div className="lg:hidden">
      <div className="max-w-xl mx-auto px-5 sm:px-6">
        <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-[#5B4DFF]">
          WHY QONCEPTO
        </p>
        <h2 className="mt-2 text-[28px] sm:text-[34px] font-bold tracking-[-0.02em] leading-[1.15] text-[#171B2A]">
          Designed for calm focus, not endless scrolling.
        </h2>
        <p className="mt-2.5 text-[14.5px] leading-[1.6] text-[#64748B]">
          Swipe through how we strip away broken PDFs, random playlists, and
          exam guesswork.
        </p>
      </div>

      {/* Native-inertia horizontal card deck (peeks adjacent slides softly) */}
      <div className="mt-6 overflow-hidden" ref={emblaRef}>
        <div className="flex">
          {ADVANTAGE_CARDS.map((card, idx) => {
            const isActive = idx === selected;
            return (
              <div
                key={card.id}
                className="flex-[0_0_88%] sm:flex-[0_0_80%] min-w-0 px-2"
              >
                <div
                  className={`h-full rounded-[22px] bg-white border border-[#E2E8F0] p-5 sm:p-6 flex flex-col justify-between transition-[transform,opacity] duration-300 ${
                    isActive
                      ? "opacity-100 scale-100 shadow-[0_12px_30px_-12px_rgba(15,23,42,0.12)]"
                      : "opacity-65 scale-[0.96] shadow-[0_4px_14px_-6px_rgba(15,23,42,0.06)]"
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-[13px] ${card.iconBg}`}
                        >
                          <Icon icon={card.icon} className="h-5 w-5" />
                        </span>
                        <span className="font-mono text-[10.5px] font-semibold tracking-[0.1em] text-[#64748B] truncate">
                          {card.index} · {card.tag}
                        </span>
                      </div>
                    </div>

                    <h3 className="mt-4 text-[19px] sm:text-[21px] font-bold tracking-[-0.02em] leading-[1.22] text-[#171B2A]">
                      {card.title}
                    </h3>

                    <p className="mt-2.5 text-[14px] leading-[1.6] text-[#64748B]">
                      {card.body}
                    </p>
                  </div>

                  <div className="mt-5 pt-3.5 border-t border-[#E2E8F0] flex items-center justify-between gap-2 font-mono text-[11px] font-medium text-[#64748B] tabular-nums">
                    <span className="truncate">{card.metaLeft}</span>
                    <span className="text-[#171B2A] font-semibold shrink-0">
                      {card.metaRight}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Thumb-friendly Bottom Centered Controls */}
      <div className="mt-5 max-w-xl mx-auto px-5 sm:px-6 flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={prev}
          aria-label="Previous advantage card"
          className="flex h-11 w-11 items-center justify-center rounded-full bg-white border border-[#E2E8F0] text-[#171B2A] active:scale-95 transition-transform shadow-[0_4px_14px_-4px_rgba(15,23,42,0.08)] cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" />
        </button>

        <div className="flex items-center gap-3">
          <span className="font-mono text-[12px] font-semibold text-[#171B2A] tabular-nums">
            {String(selected + 1).padStart(2, "0")} /{" "}
            {String(ADVANTAGE_CARDS.length).padStart(2, "0")}
          </span>
          <div className="flex items-center gap-1.5">
            {ADVANTAGE_CARDS.map((card, idx) => (
              <button
                key={card.id}
                type="button"
                onClick={() => emblaApi?.scrollTo(idx)}
                aria-label={`View advantage ${card.index}`}
                className={`h-1.5 rounded-full transition-all duration-200 cursor-pointer ${
                  idx === selected ? "w-5 bg-[#5B4DFF]" : "w-1.5 bg-[#CBD5E1]"
                }`}
              />
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={next}
          aria-label="Next advantage card"
          className="flex h-11 w-11 items-center justify-center rounded-full bg-[#171B2A] text-white active:scale-95 transition-transform shadow-[0_6px_18px_-6px_rgba(23,27,42,0.28)] cursor-pointer"
        >
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

export function AdvantagesDeckSection() {
  const prefersReducedMotion = useReducedMotion();
  const [order, setOrder] = useState<number[]>([0, 1, 2, 3]);
  const [flight, setFlight] = useState<ShuffleFlight>(null);
  const swapTimerRef = useRef<number | null>(null);
  const orderRef = useRef<number[]>([0, 1, 2, 3]);

  useEffect(() => {
    orderRef.current = order;
  }, [order]);

  useEffect(() => {
    return () => {
      if (swapTimerRef.current !== null) {
        window.clearTimeout(swapTimerRef.current);
      }
    };
  }, []);

  const commitRotation = useCallback((direction: "next" | "prev") => {
    setOrder((prev) => {
      const nextOrder =
        direction === "next"
          ? [...prev.slice(1), prev[0]]
          : [prev[prev.length - 1], ...prev.slice(0, -1)];
      orderRef.current = nextOrder;
      return nextOrder;
    });
    setFlight(null);
  }, []);

  const shuffleNext = useCallback(() => {
    if (swapTimerRef.current !== null) {
      window.clearTimeout(swapTimerRef.current);
      swapTimerRef.current = null;
      commitRotation("next");
      return;
    }

    if (prefersReducedMotion) {
      commitRotation("next");
      return;
    }

    const frontCardId = orderRef.current[0];
    setFlight({ cardId: frontCardId, direction: "next" });

    swapTimerRef.current = window.setTimeout(() => {
      swapTimerRef.current = null;
      commitRotation("next");
    }, SHUFFLE_SWAP_MS);
  }, [commitRotation, prefersReducedMotion]);

  const shufflePrev = useCallback(() => {
    if (swapTimerRef.current !== null) {
      window.clearTimeout(swapTimerRef.current);
      swapTimerRef.current = null;
      commitRotation("prev");
      return;
    }

    if (prefersReducedMotion) {
      commitRotation("prev");
      return;
    }

    const backCardId = orderRef.current[orderRef.current.length - 1];
    setFlight({ cardId: backCardId, direction: "prev" });

    swapTimerRef.current = window.setTimeout(() => {
      swapTimerRef.current = null;
      commitRotation("prev");
    }, SHUFFLE_SWAP_MS);
  }, [commitRotation, prefersReducedMotion]);

  const jumpToCard = useCallback((targetCardId: number) => {
    if (swapTimerRef.current !== null) {
      window.clearTimeout(swapTimerRef.current);
      swapTimerRef.current = null;
    }
    setFlight(null);
    setOrder((prev) => {
      const pos = prev.indexOf(targetCardId);
      if (pos <= 0) return prev;
      const rotated = [...prev.slice(pos), ...prev.slice(0, pos)];
      orderRef.current = rotated;
      return rotated;
    });
  }, []);

  const handleFrontDragEnd = useCallback(
    (_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
      if (info.offset.x > 65 || info.velocity.x > 350) {
        shuffleNext();
      } else if (info.offset.x < -65 || info.velocity.x < -350) {
        shufflePrev();
      }
    },
    [shuffleNext, shufflePrev]
  );

  // Active card shown in the counter (updates immediately when peeling starts for snappy feedback)
  const displayFrontId =
    flight?.direction === "next"
      ? order[1]
      : flight?.direction === "prev"
      ? order[order.length - 1]
      : order[0];

  return (
    <section id="why-qoncepto" className="py-14 lg:py-24 overflow-x-clip">
      {/* Mobile-Optimized 60fps Swipe Deck */}
      <MobileAdvantagesDeck />

      {/* Desktop Physical 4-Layer Shuffle Stack (Unchanged) */}
      <div className="hidden lg:block max-w-7xl mx-auto px-6 md:px-8">
        <div className="grid grid-cols-12 gap-10 items-center">
          {/* Left Column: Editorial Framing + Tactile Spring Shuffle Controls */}
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={SPRING}
            className="lg:col-span-5"
          >
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EEF2FF] px-3 py-1 font-mono text-[11px] font-semibold text-[#5B4DFF]">
              WHY QONCEPTO
            </span>
            <h2 className="mt-3 text-[32px] sm:text-[40px] font-bold tracking-[-0.02em] leading-[1.15] text-[#171B2A]">
              Designed for calm focus, not endless scrolling.
            </h2>
            <p className="mt-4 text-[15.5px] leading-[1.6] text-[#64748B]">
              Shuffle through the stacked deck to see how we strip away the
              usual semester chaos—broken PDFs, random playlists, and guesswork.
            </p>

            {/* Spring Circular Prev / Next Controls + Mono Counter */}
            <div className="mt-8 flex items-center gap-4">
              <div className="flex items-center gap-2.5">
                <motion.button
                  type="button"
                  onClick={shufflePrev}
                  whileHover={{ scale: 1.06 }}
                  whileTap={{ scale: 0.92 }}
                  transition={SPRING}
                  aria-label="Pull previous card to front"
                  className="flex h-12 w-12 items-center justify-center rounded-full bg-white border border-[#E2E8F0] text-[#171B2A] hover:border-[#5B4DFF] hover:text-[#5B4DFF] shadow-[0_4px_16px_-4px_rgba(15,23,42,0.08)] transition-colors cursor-pointer"
                >
                  <ArrowLeft className="h-4.5 w-4.5" />
                </motion.button>
                <motion.button
                  type="button"
                  onClick={shuffleNext}
                  whileHover={{ scale: 1.06 }}
                  whileTap={{ scale: 0.92 }}
                  transition={SPRING}
                  aria-label="Shuffle front card to back"
                  className="flex h-12 w-12 items-center justify-center rounded-full bg-[#171B2A] hover:bg-[#5B4DFF] text-white shadow-[0_8px_20px_-6px_rgba(23,27,42,0.28)] transition-colors cursor-pointer"
                >
                  <ArrowRight className="h-4.5 w-4.5" />
                </motion.button>
              </div>

              <div className="flex items-center gap-3 pl-2">
                <span className="font-mono text-[13px] font-semibold text-[#171B2A] tabular-nums">
                  {String(displayFrontId + 1).padStart(2, "0")} /{" "}
                  {String(ADVANTAGE_CARDS.length).padStart(2, "0")}
                </span>
                <div className="flex items-center gap-1.5">
                  {ADVANTAGE_CARDS.map((card) => (
                    <button
                      key={card.id}
                      type="button"
                      onClick={() => jumpToCard(card.id)}
                      aria-label={`Bring card ${card.index} to front`}
                      className={`h-2 rounded-full transition-all duration-300 cursor-pointer ${
                        card.id === displayFrontId
                          ? "w-6 bg-[#5B4DFF]"
                          : "w-2 bg-[#E2E8F0] hover:bg-[#CBD5E1]"
                      }`}
                    />
                  ))}
                </div>
              </div>
            </div>
          </motion.div>

          {/* Right Column: True Physical Stacked Card Shuffle Deck */}
          <motion.div
            initial={{ opacity: 0, y: 22 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ ...SPRING, delay: 0.08 }}
            className="lg:col-span-7 relative py-8 sm:px-6"
          >
            <div className="relative mx-auto w-full min-h-[370px] sm:min-h-[345px]">
              {ADVANTAGE_CARDS.map((card) => {
                const slotIndex = order.indexOf(card.id);
                const isPeelingNext =
                  flight?.direction === "next" && flight.cardId === card.id;
                const isPullingPrev =
                  flight?.direction === "prev" && flight.cardId === card.id;

                // While the front card peels out on Next, cards underneath already step 1 layer forward
                // so the next card smoothly rises into the crisp white front slot beneath it.
                const effectiveSlotIndex =
                  flight?.direction === "next" && slotIndex > 0
                    ? slotIndex - 1
                    : flight?.direction === "prev" && slotIndex < STACK_SLOTS.length - 1
                    ? slotIndex + 1
                    : slotIndex;

                const slot =
                  STACK_SLOTS[effectiveSlotIndex] ??
                  STACK_SLOTS[STACK_SLOTS.length - 1];

                const isFront = slotIndex === 0 && !isPeelingNext;
                const showContent =
                  effectiveSlotIndex === 0 || isPeelingNext || isPullingPrev;

                // Two-phase physical shuffle target:
                // - Peeling Next: swings clear to upper-right above deck (`z: 50`), then order rotates
                //   and `zIndex` flips to `10` so it slides cleanly behind the very last card.
                // - Pulling Prev: swings out left from behind deck (`z: 10`), then order rotates
                //   and `zIndex` flips to `40` so it lands right on top of the stack.
                const animateProps = isPeelingNext
                  ? {
                      x: 96,
                      y: -22,
                      rotate: 7,
                      scale: 0.96,
                      backgroundColor: "#FFFFFF",
                      borderColor: "#E2E8F0",
                    }
                  : isPullingPrev
                  ? {
                      x: -96,
                      y: -18,
                      rotate: -7,
                      scale: 0.96,
                      backgroundColor: "#FFFFFF",
                      borderColor: "#E2E8F0",
                    }
                  : {
                      x: slot.x,
                      y: slot.y,
                      rotate: slot.rotate,
                      scale: slot.scale,
                      backgroundColor: slot.bg,
                      borderColor: slot.borderColor,
                    };

                const zIndex = isPeelingNext
                  ? 50
                  : isPullingPrev
                  ? 5
                  : slot.zIndex;

                return (
                  <motion.div
                    key={card.id}
                    drag={isFront ? "x" : false}
                    dragConstraints={{ left: 0, right: 0 }}
                    dragElastic={0.42}
                    onDragEnd={isFront ? handleFrontDragEnd : undefined}
                    onClick={isFront ? shuffleNext : undefined}
                    animate={animateProps}
                    transition={
                      isPeelingNext || isPullingPrev
                        ? { duration: 0.17, ease: [0.32, 0, 0.67, 0] }
                        : SHUFFLE_SPRING
                    }
                    style={{
                      zIndex,
                      transformOrigin: "center bottom",
                    }}
                    className={`absolute inset-0 rounded-[24px] border p-7 sm:p-9 flex flex-col justify-between select-none ${
                      effectiveSlotIndex === 0 || isPeelingNext
                        ? "shadow-[0_14px_38px_-12px_rgba(15,23,42,0.12)]"
                        : "shadow-[0_4px_18px_-6px_rgba(15,23,42,0.06)]"
                    } ${
                      isFront
                        ? "cursor-grab active:cursor-grabbing"
                        : "pointer-events-none"
                    }`}
                  >
                    <motion.div
                      animate={{ opacity: showContent ? 1 : 0 }}
                      transition={{ duration: 0.16 }}
                      className="h-full flex flex-col justify-between"
                    >
                      <div>
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex items-center gap-3">
                            <span
                              className={`flex h-12 w-12 items-center justify-center rounded-[16px] ${card.iconBg}`}
                            >
                              <Icon icon={card.icon} className="h-6 w-6" />
                            </span>
                            <span className="font-mono text-[11px] font-semibold tracking-[0.12em] text-[#64748B]">
                              {card.index} · {card.tag}
                            </span>
                          </div>

                          <span
                            className={`rounded-full px-3 py-1 text-[11.5px] font-semibold ${card.pillBg}`}
                          >
                            {card.pillLabel}
                          </span>
                        </div>

                        <h3 className="mt-6 text-[22px] sm:text-[26px] font-bold tracking-[-0.02em] leading-[1.2] text-[#171B2A]">
                          {card.title}
                        </h3>

                        <p className="mt-3.5 text-[15px] sm:text-[15.5px] leading-[1.65] text-[#64748B]">
                          {card.body}
                        </p>
                      </div>

                      <div className="mt-7 pt-4 border-t border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2 font-mono text-[12px] font-medium text-[#64748B] tabular-nums">
                        <span>{card.metaLeft}</span>
                        <span className="text-[#171B2A] font-semibold">
                          {card.metaRight}
                        </span>
                      </div>
                    </motion.div>
                  </motion.div>
                );
              })}
            </div>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
