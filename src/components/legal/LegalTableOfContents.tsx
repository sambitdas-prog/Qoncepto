"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { ListOrdered, ChevronDown, X } from "lucide-react";
import { scrollLegalToSection } from "@/components/legal/LegalSmoothScroll";

export interface TocItem {
  id: string;
  number: string;
  label: string;
}

interface LegalTableOfContentsProps {
  items: TocItem[];
  title?: string;
  contactEmail?: string;
  contactLabel?: string;
}

export function LegalTableOfContents({
  items,
  title = "Table of Contents",
  contactEmail = "management.qoncepto@gmail.com",
  contactLabel = "Need clarification?",
}: LegalTableOfContentsProps) {
  const [activeId, setActiveId] = useState<string>(items[0]?.id || "");
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const id = window.requestAnimationFrame(() => setMounted(true));
    return () => window.cancelAnimationFrame(id);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || items.length === 0) return;

    const scrollContainer = document.getElementById("legal-content-scroll");
    const isDesktop = window.innerWidth >= 1024;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            setActiveId(entry.target.id);
          }
        });
      },
      {
        root: isDesktop && scrollContainer ? scrollContainer : null,
        rootMargin: "-40px 0px -65% 0px",
        threshold: 0,
      }
    );

    items.forEach((item) => {
      const el = document.getElementById(item.id);
      if (el) observer.observe(el);
    });

    return () => observer.disconnect();
  }, [items]);

  useEffect(() => {
    if (!isMobileOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsMobileOpen(false);
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isMobileOpen]);

  const handleScrollTo = (id: string, e: React.MouseEvent) => {
    e.preventDefault();
    const el = document.getElementById(id);

    if (el) {
      scrollLegalToSection(el);
      window.history.replaceState(null, "", `#${id}`);
      setActiveId(id);
      setIsMobileOpen(false);
    }
  };

  const activeItem = items.find((i) => i.id === activeId) || items[0];

  return (
    <>
      {/* Mobile Pinned Trigger + Floating Sliding Container (Visible on < lg screens) */}
      <div className="lg:hidden rounded-xl border border-slate-200/90 bg-white/95 shadow-xs">
        <button
          type="button"
          onClick={() => setIsMobileOpen((prev) => !prev)}
          className="flex w-full items-center justify-between px-3 py-2 sm:p-3 text-left transition-colors hover:bg-slate-50/70 cursor-pointer"
          aria-expanded={isMobileOpen}
          aria-haspopup="dialog"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
              <ListOrdered className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Table of Contents ({items.length} Sections)
              </span>
              <span className="block truncate text-xs font-semibold text-slate-800">
                {activeItem?.number}. {activeItem?.label}
              </span>
            </div>
          </div>
          <ChevronDown
            className={`h-4 w-4 text-slate-500 shrink-0 transition-transform duration-200 ${
              isMobileOpen ? "rotate-180" : ""
            }`}
          />
        </button>
      </div>

      {mounted &&
        createPortal(
          <AnimatePresence>
            {isMobileOpen && (
              <>
                <motion.div
                  key="legal-toc-backdrop"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.16 }}
                  onClick={() => setIsMobileOpen(false)}
                  aria-hidden="true"
                  className="fixed inset-0 z-40 lg:hidden bg-slate-950/20 backdrop-blur-[2px]"
                />

                <motion.div
                  key="legal-toc-sheet"
                  role="dialog"
                  aria-label={title}
                  initial={{ opacity: 0, x: -24 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -20 }}
                  transition={{ type: "spring", stiffness: 380, damping: 30 }}
                  className="fixed inset-x-3 top-[120px] sm:top-[132px] z-[45] lg:hidden rounded-2xl border border-slate-200/90 bg-white/95 backdrop-blur-xl shadow-[0_20px_50px_-12px_rgba(15,23,42,0.22)] max-h-[calc(100dvh-8.5rem)] flex flex-col overflow-hidden"
                >
                  <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-slate-100 shrink-0">
                    <div className="flex items-center gap-2">
                      <ListOrdered className="h-3.5 w-3.5 text-slate-600" />
                      <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-700">
                        {title}
                      </span>
                      <span className="text-[10.5px] font-medium text-slate-400">
                        ({items.length})
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsMobileOpen(false)}
                      aria-label="Close table of contents"
                      className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <nav
                    aria-label="Table of contents"
                    className="p-2 overflow-y-auto space-y-0.5"
                  >
                    {items.map((item) => {
                      const isActive = activeId === item.id;
                      return (
                        <a
                          key={item.id}
                          href={`#${item.id}`}
                          onClick={(e) => handleScrollTo(item.id, e)}
                          className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-[12.5px] leading-snug transition-colors ${
                            isActive
                              ? "bg-slate-900 text-white font-semibold"
                              : "text-slate-700 hover:bg-slate-100 hover:text-slate-950 font-medium"
                          }`}
                        >
                          <span
                            className={`shrink-0 text-[10.5px] font-mono ${
                              isActive ? "text-slate-300" : "text-slate-400"
                            }`}
                          >
                            {item.number}
                          </span>
                          <span className="truncate">{item.label}</span>
                        </a>
                      );
                    })}
                  </nav>
                </motion.div>
              </>
            )}
          </AnimatePresence>,
          document.body
        )}

      {/* Desktop Dedicated Container Content (Stationary & Separate from Document Scroll) */}
      <div className="hidden lg:flex lg:flex-col h-full justify-between">
        <div>
          {/* Header */}
          <div className="mb-3 pb-3 border-b border-slate-200/80 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ListOrdered className="h-4 w-4 text-slate-600" />
              <p className="text-xs font-black uppercase tracking-[0.16em] text-slate-700">
                {title}
              </p>
            </div>
            <span className="text-[11px] font-semibold text-slate-400">
              {items.length} Sections
            </span>
          </div>

          {/* Row-wise Navigation List */}
          <nav aria-label="Table of contents" className="space-y-1">
            {items.map((item) => {
              const isActive = activeId === item.id;
              return (
                <a
                  key={item.id}
                  href={`#${item.id}`}
                  onClick={(e) => handleScrollTo(item.id, e)}
                  className={`group relative flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs transition-all duration-150 ${
                    isActive
                      ? "bg-slate-900 text-white font-bold shadow-xs"
                      : "text-slate-600 hover:bg-white hover:text-slate-900 hover:shadow-xs font-medium"
                  }`}
                >
                  {/* Left accent marker on active */}
                  {isActive && (
                    <span className="absolute left-1 h-3.5 w-1 rounded-full bg-slate-400" />
                  )}

                  {/* Section Number */}
                  <span
                    className={`shrink-0 text-[11px] font-mono transition-colors ${
                      isActive
                        ? "text-slate-300 pl-1.5"
                        : "text-slate-400 group-hover:text-slate-700"
                    }`}
                  >
                    {item.number}
                  </span>

                  {/* Section Label */}
                  <span className="truncate leading-tight">
                    {item.label}
                  </span>
                </a>
              );
            })}
          </nav>
        </div>

        {/* Bottom Support Callout in Left Container */}
        <div className="mt-8 pt-4 border-t border-slate-200/80 text-[11px] text-slate-500 space-y-1">
          <p className="font-semibold text-slate-700">{contactLabel}</p>
          <p className="leading-relaxed">
            Contact our team at{" "}
            <a
              href={`mailto:${contactEmail}`}
              className="text-slate-900 font-semibold underline hover:text-slate-700 break-all"
            >
              {contactEmail}
            </a>
          </p>
        </div>
      </div>
    </>
  );
}
