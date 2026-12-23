"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, ArrowUp } from "lucide-react";
import { Logo } from "@/components/brand/Logo";
import { CopyrightYear } from "@/components/brand/CopyrightYear";
import { PLATFORM_INFO, POLICY_BRANCHES } from "@/lib/legal/navigation";

const SPRING = { type: "spring" as const, stiffness: 300, damping: 25 };

const EXPLORE_LINKS = [
  { href: "#workspace-preview", label: "Workspace" },
  { href: "#why-qoncepto", label: "Advantages" },
  { href: "#faq", label: "FAQ" },
  { href: "#proctored-mock", label: "Mock Tests" },
] as const;

const BRANCH_HEADINGS: Record<string, string> = {
  legal: "Legal",
  safety: "Safety",
  company: "Company",
};

export function LandingFooter() {
  const [showBackToTop, setShowBackToTop] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      setShowBackToTop(window.scrollY > 220);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <>
      <footer className="pt-14 pb-12">
        <div className="max-w-7xl mx-auto px-6 md:px-8">
          {/* Closing CTA Banner */}
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={SPRING}
            className="rounded-[24px] bg-white border border-[#E2E8F0] p-8 sm:p-12 shadow-[0_4px_24px_-4px_rgba(15,23,42,0.06)] flex flex-col lg:flex-row items-start lg:items-center justify-between gap-8"
          >
            <div className="max-w-xl">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EEF2FF] px-3 py-1 font-mono text-[11px] font-semibold text-[#5B4DFF]">
                WHAT ARE YOU WAITING FOR?
              </span>
              <h2 className="mt-3 text-[28px] sm:text-[36px] font-bold tracking-[-0.02em] leading-[1.15] text-[#171B2A]">
                Pick your semester. Open your syllabus. Start calmly.
              </h2>
              <p className="mt-2.5 text-[15px] leading-[1.6] text-[#64748B]">
                Create your Qoncepto account and get instant access to your
                structured workspace.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2.5 w-full sm:w-auto sm:flex sm:flex-wrap sm:items-center sm:gap-3 shrink-0">
              <Link
                href="/sign-up"
                className="group inline-flex items-center justify-center sm:justify-start gap-2 sm:gap-3 pl-4 sm:pl-6 pr-1.5 sm:pr-2 py-1.5 sm:py-2 rounded-full bg-[#5B4DFF] hover:bg-[#4636E3] text-white text-[13.5px] sm:text-[14.5px] font-semibold shadow-[0_10px_24px_-6px_rgba(91,77,255,0.45)] transition-colors whitespace-nowrap"
              >
                <span className="sm:hidden">Start Free</span>
                <span className="hidden sm:inline">Create Free Account</span>
                <span className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-full bg-white text-[#5B4DFF] transition-transform duration-200 group-hover:translate-x-0.5 shrink-0">
                  <ArrowRight className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                </span>
              </Link>
              <Link
                href="/sign-in"
                className="inline-flex items-center justify-center px-4 sm:px-5 py-2.5 sm:py-3 rounded-full bg-[#F8FAFC] hover:bg-[#EEF2FF] border border-[#E2E8F0] text-[13.5px] sm:text-[14px] font-semibold text-[#171B2A] hover:text-[#5B4DFF] transition-colors whitespace-nowrap"
              >
                Sign in
              </Link>
            </div>
          </motion.div>

          {/* Minimal Embedded Footer — Directly on #FAF8FF Canvas */}
          <div className="mt-16 pt-12 border-t border-[#E2E8F0] grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-8 items-start">
            {/* Brand Identity & Office Address (4 cols) */}
            <div className="lg:col-span-4 space-y-3.5">
              <Link href="/" className="inline-flex items-center">
                <Logo size="sm" subtitle="Syllabus To Mastery" />
              </Link>
              <address className="not-italic text-[13px] leading-[1.65] text-[#64748B] max-w-xs">
                {PLATFORM_INFO.address.line1}
                <br />
                {PLATFORM_INFO.address.line2}
                <br />
                {PLATFORM_INFO.address.city}, {PLATFORM_INFO.address.state} –{" "}
                {PLATFORM_INFO.address.pinCode}, {PLATFORM_INFO.address.country}
              </address>
              <p className="font-mono text-[11.5px] text-[#64748B]">
                <a
                  href={`mailto:${PLATFORM_INFO.emails.support}`}
                  className="hover:text-[#5B4DFF] transition-colors"
                >
                  {PLATFORM_INFO.emails.support}
                </a>
              </p>
            </div>

            {/* Aligned 4-Column Directory (8 cols) */}
            <div className="lg:col-span-8 grid grid-cols-2 sm:grid-cols-4 gap-8">
              <div>
                <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-[#171B2A] mb-4 whitespace-nowrap">
                  Platform
                </p>
                <ul className="space-y-2.5 text-[13px] text-[#64748B]">
                  {EXPLORE_LINKS.map((item) => (
                    <li key={item.href}>
                      <a
                        href={item.href}
                        className="hover:text-[#5B4DFF] transition-colors whitespace-nowrap"
                      >
                        {item.label}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>

              {POLICY_BRANCHES.map((branch) => (
                <div key={branch.id}>
                  <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-[#171B2A] mb-4 whitespace-nowrap">
                    {BRANCH_HEADINGS[branch.id] ?? branch.label}
                  </p>
                  <ul className="space-y-2.5 text-[13px] text-[#64748B]">
                    {branch.items.map((item) => (
                      <li key={item.key}>
                        <Link
                          href={item.href}
                          className="hover:text-[#5B4DFF] transition-colors"
                        >
                          {item.shortLabel}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>

          {/* Clean Copyright Strip */}
          <div className="mt-12 pt-6 border-t border-[#E2E8F0] flex flex-col sm:flex-row items-center justify-between gap-3 text-[12px] text-[#64748B]">
            <p>
              © <CopyrightYear /> {PLATFORM_INFO.name}. All rights reserved.
            </p>
            <p className="font-mono text-[11px] tabular-nums">
              {PLATFORM_INFO.domain} · MAKAUT &amp; AICTE Curricular Workspace
            </p>
          </div>
        </div>
      </footer>

      {/* Floating Bottom-Right Circular Back-to-Top Button (Reveals label only on hover) */}
      <AnimatePresence>
        {showBackToTop && (
          <motion.a
            href="#top"
            aria-label="Back to top"
            initial={{ opacity: 0, y: 14, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.9 }}
            whileTap={{ scale: 0.95 }}
            transition={SPRING}
            className="group fixed bottom-6 right-6 z-40 inline-flex h-11 items-center justify-center rounded-full bg-white hover:bg-[#171B2A] text-[#171B2A] hover:text-white border border-[#E2E8F0] hover:border-[#171B2A] px-3 hover:px-4 shadow-[0_8px_24px_-6px_rgba(15,23,42,0.14)] transition-[background-color,color,border-color,padding] duration-200"
          >
            <ArrowUp className="h-4 w-4 shrink-0 transition-transform duration-200 group-hover:-translate-y-0.5" />
            <span className="max-w-0 overflow-hidden whitespace-nowrap text-[12.5px] font-semibold opacity-0 transition-all duration-200 ease-out group-hover:ml-2 group-hover:max-w-[90px] group-hover:opacity-100">
              Back to top
            </span>
          </motion.a>
        )}
      </AnimatePresence>
    </>
  );
}
