"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, ChevronDown, Menu, X } from "lucide-react";
import { Logo } from "@/components/brand/Logo";
import { LegalSmoothScroll } from "@/components/legal/LegalSmoothScroll";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import {
  POLICY_BRANCHES,
  type LegalDocKey,
  type PolicyBranch,
} from "@/lib/legal/navigation";

interface LegalHeaderProps {
  activeTab: LegalDocKey;
}

const LEGAL_NAV_TAB_CLASS =
  "h-9 inline-flex items-center gap-1 rounded-md px-2.5 xl:px-3 text-[13px] leading-none whitespace-nowrap transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400";

export function LegalHeader({ activeTab }: LegalHeaderProps) {
  const router = useRouter();
  const [openBranch, setOpenBranch] = useState<PolicyBranch["id"] | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);
  const [showSignIn, setShowSignIn] = useState(false);
  const headerRef = useRef<HTMLElement>(null);

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;

    void (async () => {
      try {
        const supabase = createBrowserSupabaseClient();
        const { data } = await supabase.auth.getSession();
        if (active) {
          setShowSignIn(!data.session?.user);
        }

        const {
          data: { subscription },
        } = supabase.auth.onAuthStateChange((_event, session) => {
          if (active) {
            setShowSignIn(!session?.user);
          }
        });
        unsubscribe = () => subscription.unsubscribe();
      } catch {
        if (active) setShowSignIn(true);
      }
    })();

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, []);

  const handleMobileBack = () => {
    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back();
      return;
    }
    router.push("/");
  };

  useEffect(() => {
    const syncScroll = () => setIsScrolled(window.scrollY > 10);
    syncScroll();
    window.addEventListener("scroll", syncScroll, { passive: true });
    return () => window.removeEventListener("scroll", syncScroll);
  }, []);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        headerRef.current &&
        !headerRef.current.contains(event.target as Node)
      ) {
        setOpenBranch(null);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpenBranch(null);
        setMobileOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  return (
    <>
      <LegalSmoothScroll activeKey={activeTab} />
      <header
        ref={headerRef}
        className={`sticky top-0 z-50 w-full transition-colors duration-300 ${
          isScrolled || mobileOpen
            ? "bg-white/90 backdrop-blur-md"
            : "bg-transparent"
        }`}
      >
      <div className="mx-auto flex h-14 sm:h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8 gap-4">
        {/* Left: Logo & Home Backlink */}
        <div className="flex items-center gap-4 shrink-0">
          <Link href="/" className="flex items-center gap-2 group">
            <Logo size="sm" withText={true} />
          </Link>
          <span className="hidden sm:inline-block h-4 w-px bg-slate-200" />
          <Link
            href="/"
            className="hidden sm:inline-flex h-9 items-center gap-1.5 text-[13px] font-medium text-slate-500 hover:text-slate-900 transition-colors whitespace-nowrap"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Platform</span>
          </Link>
        </div>

        {/* Right: 3 Uniform Branch Tabs + Sign In */}
        <div className="flex items-center gap-1.5">
          <nav
            aria-label="Policy and company navigation"
            className="hidden lg:flex items-center gap-0.5"
          >
            {POLICY_BRANCHES.map((branch) => {
              const hasActiveItem = branch.items.some(
                (item) => item.key === activeTab
              );
              const isOpen = openBranch === branch.id;
              const alignClass =
                branch.id === "company" ? "right-0" : "left-0";

              return (
                <div
                  key={branch.id}
                  className="relative flex items-center"
                  onMouseEnter={() => setOpenBranch(branch.id)}
                  onMouseLeave={() =>
                    setOpenBranch((prev) => (prev === branch.id ? null : prev))
                  }
                >
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    aria-haspopup="menu"
                    onClick={() =>
                      setOpenBranch((prev) =>
                        prev === branch.id ? null : branch.id
                      )
                    }
                    className={`${LEGAL_NAV_TAB_CLASS} ${
                      hasActiveItem
                        ? "bg-slate-100 text-slate-950 font-semibold"
                        : isOpen
                        ? "bg-slate-100/80 text-slate-950 font-medium"
                        : "text-slate-600 hover:bg-slate-100/70 hover:text-slate-950 font-medium"
                    }`}
                  >
                    <span>{branch.label}</span>
                    <ChevronDown
                      className={`h-3.5 w-3.5 transition-transform duration-150 ${
                        isOpen
                          ? "rotate-180 text-slate-900"
                          : "text-slate-400"
                      }`}
                    />
                  </button>

                  <div
                    aria-hidden={!isOpen}
                    className={`absolute ${alignClass} top-full pt-2 z-50 transition-all duration-150 ${
                      isOpen
                        ? "opacity-100 visible pointer-events-auto translate-y-0"
                        : "opacity-0 invisible pointer-events-none -translate-y-1"
                    }`}
                  >
                    <div
                      role="menu"
                      aria-label={branch.label}
                      className="w-68 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg shadow-slate-900/5"
                    >
                      <div className="space-y-0.5">
                        {branch.items.map((item) => {
                          const isActive = item.key === activeTab;
                          return (
                            <Link
                              key={item.key}
                              href={item.href}
                              role="menuitem"
                              tabIndex={isOpen ? 0 : -1}
                              onClick={() => setOpenBranch(null)}
                              className={`block rounded-lg px-3 py-2.5 transition-colors ${
                                isActive
                                  ? "bg-slate-900 text-white"
                                  : "text-slate-700 hover:bg-slate-100/80 hover:text-slate-950"
                              }`}
                            >
                              <span className="block text-[13px] font-semibold leading-snug">
                                {item.label}
                              </span>
                              <span
                                className={`block text-[11.5px] mt-0.5 leading-snug ${
                                  isActive
                                    ? "text-slate-300"
                                    : "text-slate-500"
                                }`}
                              >
                                {item.description}
                              </span>
                            </Link>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </nav>

          {showSignIn && (
            <>
              <span
                className="hidden lg:inline-block h-4 w-px bg-slate-200 mx-1.5"
                aria-hidden="true"
              />

              <Link
                href="/sign-in"
                className="hidden md:inline-flex h-9 items-center rounded-md border border-slate-200 px-3.5 text-[13px] font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-950 transition-colors whitespace-nowrap"
              >
                Sign In
              </Link>
            </>
          )}

          <button
            type="button"
            onClick={handleMobileBack}
            className="sm:hidden inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200/90 bg-white/90 px-2.5 text-[12px] font-medium text-slate-600 active:bg-slate-100 transition-colors cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-expanded={mobileOpen}
            aria-label={
              mobileOpen
                ? "Close policy navigation"
                : "Open policy navigation"
            }
            className="lg:hidden inline-flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-lg sm:rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
          >
            {mobileOpen ? (
              <X className="h-4 w-4" />
            ) : (
              <Menu className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>

      {/* Smooth Fade-Out Edge Instead of Solid Border (Desktop) */}
      <div
        aria-hidden="true"
        className={`hidden lg:block pointer-events-none absolute inset-x-0 top-full h-8 bg-gradient-to-b from-white/92 via-white/45 to-transparent transition-opacity duration-300 ${
          isScrolled && !mobileOpen ? "opacity-100" : "opacity-0"
        }`}
      />
      </header>

      {/* Mobile Floating Popup Menu (< lg) */}
      <AnimatePresence>
        {mobileOpen && (
          <>
            <motion.div
              key="legal-mobile-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              onClick={() => setMobileOpen(false)}
              aria-hidden="true"
              className="fixed inset-0 z-[55] lg:hidden bg-slate-950/20 backdrop-blur-[2px]"
            />

            <motion.div
              key="legal-mobile-popup"
              role="dialog"
              aria-label="Policy navigation"
              initial={{ opacity: 0, scale: 0.92, y: -8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: -6 }}
              transition={{ type: "spring", stiffness: 420, damping: 28 }}
              style={{ transformOrigin: "top right" }}
              className="fixed inset-x-3 top-[62px] sm:top-[70px] z-[60] lg:hidden rounded-2xl border border-slate-200/90 bg-white/95 backdrop-blur-xl shadow-[0_20px_50px_-12px_rgba(15,23,42,0.22)] p-3.5 max-h-[calc(100dvh-4.75rem)] overflow-y-auto space-y-2.5"
            >
              <div className="space-y-2.5 sm:grid sm:grid-cols-3 sm:gap-3 sm:space-y-0">
                {POLICY_BRANCHES.map((branch) => (
                  <div
                    key={branch.id}
                    className="rounded-xl border border-slate-200/80 bg-slate-50/75 p-2.5"
                  >
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5 px-1">
                      {branch.label}
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-1 gap-1">
                      {branch.items.map((item) => {
                        const isActive = item.key === activeTab;
                        return (
                          <Link
                            key={item.key}
                            href={item.href}
                            onClick={() => setMobileOpen(false)}
                            className={`block rounded-lg px-2.5 py-1.5 text-[12px] leading-snug transition-colors ${
                              isActive
                                ? "bg-slate-900 text-white font-semibold"
                                : "text-slate-700 hover:bg-white hover:text-slate-950 font-medium"
                            }`}
                          >
                            <span className="sm:hidden">{item.shortLabel}</span>
                            <span className="hidden sm:inline">{item.label}</span>
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                <Link
                  href="/"
                  onClick={() => setMobileOpen(false)}
                  className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-slate-600 hover:text-slate-900"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>Back to Platform</span>
                </Link>
                {showSignIn && (
                  <Link
                    href="/sign-in"
                    onClick={() => setMobileOpen(false)}
                    className="inline-flex h-8 items-center rounded-lg border border-slate-200 bg-white px-3 text-[12.5px] font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Sign In
                  </Link>
                )}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </>
  );
}
