"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { ArrowUpRight, ChevronDown, Menu, X } from "lucide-react";
import { Logo } from "@/components/brand/Logo";
import { POLICY_BRANCHES } from "@/lib/legal/navigation";

const NAV_LINKS = [
  { href: "#workspace-preview", label: "Workspace" },
  { href: "#why-qoncepto", label: "Advantages" },
  { href: "#faq", label: "FAQ" },
  { href: "#proctored-mock", label: "Mock Tests" },
] as const;

export function LandingNavbar() {
  const [policiesOpen, setPoliciesOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);
  const navRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const syncScrollState = () => {
      setIsScrolled(window.scrollY > 12);
    };
    syncScrollState();
    window.addEventListener("scroll", syncScrollState, { passive: true });
    return () => window.removeEventListener("scroll", syncScrollState);
  }, []);

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (navRef.current && !navRef.current.contains(e.target as Node)) {
        setPoliciesOpen(false);
        setMobileOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setPoliciesOpen(false);
        setMobileOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  return (
    <header
      ref={navRef}
      className={`sticky top-0 z-50 transition-colors duration-300 ${
        isScrolled
          ? "bg-[#FAF8FF]/88 backdrop-blur-md"
          : "bg-transparent"
      }`}
    >
      <div className="max-w-7xl mx-auto px-6 md:px-8 h-[72px] flex md:grid md:grid-cols-[1fr_auto_1fr] items-center justify-between gap-6">
        {/* Left: Brand + Tagline */}
        <Link
          href="/"
          className="inline-flex items-center justify-self-start shrink-0 rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-[#5B4DFF]/40"
        >
          <Logo size="sm" subtitle="Syllabus To Mastery" />
        </Link>

        {/* Center: Free, Unwrapped Navigation Links (Mathematically Centered) */}
        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center justify-self-center gap-7"
        >
          {NAV_LINKS.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="py-1 text-[14px] font-medium text-[#64748B] hover:text-[#171B2A] transition-colors focus:outline-none focus-visible:text-[#5B4DFF]"
            >
              {item.label}
            </a>
          ))}

          <div className="relative">
            <button
              type="button"
              aria-expanded={policiesOpen}
              aria-haspopup="menu"
              onClick={() => setPoliciesOpen((v) => !v)}
              className={`inline-flex items-center gap-1 py-1 text-[14px] font-medium transition-colors cursor-pointer focus:outline-none focus-visible:text-[#5B4DFF] ${
                policiesOpen
                  ? "text-[#5B4DFF]"
                  : "text-[#64748B] hover:text-[#171B2A]"
              }`}
            >
              <span>Policies</span>
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform duration-200 ${
                  policiesOpen ? "rotate-180" : ""
                }`}
              />
            </button>

            <AnimatePresence>
              {policiesOpen && (
                <motion.div
                  initial={{ opacity: 0, y: 8, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 6, scale: 0.98 }}
                  transition={{ type: "spring", stiffness: 360, damping: 28 }}
                  className="absolute left-1/2 -translate-x-1/2 top-[calc(100%+16px)] w-[540px] rounded-[20px] bg-white border border-[#E2E8F0] p-5 shadow-[0_18px_42px_-12px_rgba(15,23,42,0.12)] grid grid-cols-3 gap-5"
                >
                  {POLICY_BRANCHES.map((branch) => (
                    <div key={branch.id}>
                      <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#64748B] mb-2.5">
                        {branch.label}
                      </p>
                      <ul className="space-y-1.5">
                        {branch.items.map((doc) => (
                          <li key={doc.key}>
                            <Link
                              href={doc.href}
                              onClick={() => setPoliciesOpen(false)}
                              className="block rounded-lg px-2 py-1.5 -mx-2 text-xs font-medium text-[#171B2A] hover:bg-[#EEF2FF] hover:text-[#5B4DFF] transition-colors"
                            >
                              {doc.shortLabel}
                            </Link>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </nav>

        {/* Right: Actions */}
        <div className="hidden md:flex items-center justify-self-end gap-3 shrink-0">
          <Link
            href="/sign-in"
            className="px-4 py-2 rounded-full text-[13.5px] font-semibold text-[#171B2A] hover:text-[#5B4DFF] transition-colors"
          >
            Sign in
          </Link>
          <Link
            href="/sign-up"
            className="group inline-flex items-center gap-2.5 pl-4 pr-1.5 py-1.5 rounded-full bg-[#171B2A] hover:bg-[#5B4DFF] text-white text-[13.5px] font-semibold transition-colors shadow-[0_4px_16px_-4px_rgba(23,27,42,0.28)]"
          >
            <span>Start Free</span>
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white text-[#171B2A] transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5">
              <ArrowUpRight className="h-3.5 w-3.5" />
            </span>
          </Link>
        </div>

        {/* Mobile Toggle */}
        <button
          type="button"
          onClick={() => setMobileOpen((v) => !v)}
          aria-label="Toggle navigation menu"
          aria-expanded={mobileOpen}
          className="md:hidden flex h-10 w-10 items-center justify-center rounded-full bg-white border border-[#E2E8F0] text-[#171B2A] shadow-[0_4px_14px_-4px_rgba(15,23,42,0.08)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#5B4DFF]/40 cursor-pointer"
        >
          {mobileOpen ? (
            <X className="h-4.5 w-4.5" />
          ) : (
            <Menu className="h-4.5 w-4.5" />
          )}
        </button>
      </div>

      {/* Smooth Fade-Out Edge Instead of Solid Border (Visible Only While Scrolling) */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-x-0 top-full h-9 bg-gradient-to-b from-[#FAF8FF]/92 via-[#FAF8FF]/45 to-transparent transition-opacity duration-300 ${
          isScrolled && !mobileOpen ? "opacity-100" : "opacity-0"
        }`}
      />

      {/* Floating Compact Mobile Menu Container */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0, y: -10, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.96 }}
            transition={{ type: "spring", stiffness: 380, damping: 28 }}
            style={{ transformOrigin: "top right" }}
            className="md:hidden absolute left-4 right-4 top-[calc(100%+6px)] z-50 rounded-[22px] bg-white/98 backdrop-blur-md border border-[#E2E8F0] p-4 shadow-[0_20px_50px_-14px_rgba(15,23,42,0.18)]"
          >
            <div className="grid grid-cols-2 gap-1.5">
              {NAV_LINKS.map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className="px-3.5 py-2.5 rounded-[12px] text-[13.5px] font-semibold text-[#171B2A] hover:bg-[#FAF8FF] active:bg-[#EEF2FF] transition-colors"
                >
                  {item.label}
                </a>
              ))}
            </div>

            <div className="mt-3 pt-3 border-t border-[#E2E8F0] grid grid-cols-2 gap-2.5">
              <Link
                href="/sign-in"
                onClick={() => setMobileOpen(false)}
                className="inline-flex items-center justify-center py-2.5 px-4 rounded-full bg-[#F8FAFC] border border-[#E2E8F0] text-[#171B2A] text-[13px] font-semibold"
              >
                Sign in
              </Link>
              <Link
                href="/sign-up"
                onClick={() => setMobileOpen(false)}
                className="inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-full bg-[#5B4DFF] text-white text-[13px] font-semibold shadow-[0_8px_20px_-6px_rgba(91,77,255,0.45)]"
              >
                <span>Start Free</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
