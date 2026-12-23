"use client";

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { LogOut, Settings, UserCircle2 } from "lucide-react";
import { useOptionalStudentProfile } from "@/components/profile/StudentProfileContext";
import { performStudentSignOut } from "@/lib/auth/client-signout";
import { getStudentAvatarColorClass } from "@/lib/profile/avatar-color";

interface UserMenuProps {
  studentName?: string;
  avatarUrl?: string | null;
}

export function StudentHeaderName({
  fallbackName = "Student",
}: {
  fallbackName?: string;
}) {
  const profile = useOptionalStudentProfile();
  return <>{profile?.studentName || fallbackName}</>;
}

export function UserMenu({
  studentName = "Student",
  avatarUrl,
}: UserMenuProps) {
  const profile = useOptionalStudentProfile();
  const pathname = usePathname();

  const [open, setOpen] = useState(false);
  const [hasOpened, setHasOpened] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [menuPos, setMenuPos] = useState({ top: 60, right: 16 });
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    queueMicrotask(() => setOpen(false));
  }, [pathname]);

  const resolvedName = profile?.studentName || studentName;
  const resolvedAvatarUrl =
    profile !== null ? profile.avatarUrl : avatarUrl ?? null;
  const avatarColorClass = getStudentAvatarColorClass(
    profile?.student.id || profile?.student.email || resolvedName
  );

  const initials =
    resolvedName
      .trim()
      .split(/\s+/)
      .map((part) => part[0])
      .join("")
      .slice(0, 2)
      .toUpperCase() || "S";

  useEffect(() => {
    if (!open) return;
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", handleEscape);
    return () => document.removeEventListener("keydown", handleEscape);
  }, [open]);

  const handleToggle = () => {
    if (!open && buttonRef.current) {
      const rect = buttonRef.current.getBoundingClientRect();
      setMenuPos({
        top: Math.round(rect.bottom + 10),
        right: Math.max(12, Math.round(window.innerWidth - rect.right)),
      });
    }
    setHasOpened(true);
    setOpen((prev) => !prev);
  };

  const handleOpenProfile = () => {
    setOpen(false);
    profile?.openProfile("main");
  };

  const handleSignOut = async () => {
    try {
      setSigningOut(true);
      setOpen(false);
      await performStudentSignOut();
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <div className="relative inline-block text-left">
      <button
        ref={buttonRef}
        type="button"
        onClick={handleToggle}
        aria-label="Open account menu"
        aria-expanded={open}
        aria-haspopup="menu"
        className={`w-8 h-8 sm:w-9 sm:h-9 rounded-full ring-2 transition-all flex items-center justify-center overflow-hidden ${avatarColorClass} text-[11px] sm:text-xs font-extrabold shadow-2xs cursor-pointer touch-manipulation ${
          open
            ? "ring-amber-400 scale-[1.03]"
            : "ring-slate-200/80 dark:ring-white/15 hover:ring-[#5B4DFF]/40"
        }`}
      >
        {resolvedAvatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={resolvedAvatarUrl}
            alt={resolvedName}
            className="w-full h-full object-cover"
          />
        ) : (
          <span>{initials}</span>
        )}
      </button>

      {hasOpened &&
        createPortal(
          <AnimatePresence>
            {open && (
              <motion.div
                key="header-avatar-overlay"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.14 }}
                onClick={() => setOpen(false)}
                className="fixed inset-0 z-50 bg-slate-950/10 backdrop-blur-[1.5px]"
              >
                <motion.div
                  key="header-avatar-menu"
                  role="menu"
                  aria-label="Account options"
                  style={{ top: menuPos.top, right: menuPos.right }}
                  initial={{ opacity: 0, scale: 0.9, y: -10 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.92, y: -8 }}
                  transition={{
                    type: "spring",
                    stiffness: 440,
                    damping: 30,
                    mass: 0.72,
                  }}
                  onClick={(e) => e.stopPropagation()}
                  className="qoncepto-liquid-glass fixed w-52 overflow-hidden rounded-[20px] p-1.5 text-[#171B2A] dark:text-slate-100 origin-top-right"
                >
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-5 top-0 h-px bg-gradient-to-r from-transparent via-white dark:via-white/25 to-transparent"
                  />

                  <div className="space-y-0.5">
                    {profile && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={handleOpenProfile}
                        className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-[14px] text-[13px] font-semibold text-[#171B2A] dark:text-slate-100 hover:bg-white/70 dark:hover:bg-white/10 active:bg-white/80 dark:active:bg-white/15 transition-colors cursor-pointer touch-manipulation"
                      >
                        <UserCircle2 className="h-4 w-4 text-slate-600 dark:text-slate-300 shrink-0" />
                        <span>User Profile</span>
                      </button>
                    )}

                    <Link
                      href="/app/dashboard?tab=settings"
                      role="menuitem"
                      onClick={() => setOpen(false)}
                      className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-[14px] text-[13px] font-semibold text-[#171B2A] dark:text-slate-100 hover:bg-white/70 dark:hover:bg-white/10 active:bg-white/80 dark:active:bg-white/15 transition-colors touch-manipulation"
                    >
                      <Settings className="h-4 w-4 text-slate-600 dark:text-slate-300 shrink-0" />
                      <span>Settings</span>
                    </Link>
                  </div>

                  <div
                    aria-hidden="true"
                    className="my-1.5 mx-2 h-px bg-slate-900/[0.08] dark:bg-white/10"
                  />

                  <button
                    type="button"
                    role="menuitem"
                    disabled={signingOut}
                    onClick={() => void handleSignOut()}
                    className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-[14px] text-[13px] font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50/80 dark:hover:bg-rose-500/15 active:bg-rose-50 dark:active:bg-rose-500/20 transition-colors cursor-pointer touch-manipulation disabled:opacity-50"
                  >
                    <LogOut className="h-4 w-4 shrink-0" />
                    <span>{signingOut ? "Signing out..." : "Sign Out"}</span>
                  </button>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </div>
  );
}
