"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Moon, Sun } from "lucide-react";
import { useAppTheme } from "@/components/theme/AppThemeProvider";

export const THEME_BUTTON_STORAGE_KEY = "qoncepto_theme_button_enabled";
export const THEME_BUTTON_CHANGE_EVENT = "qoncepto:theme-button-changed";

export function readThemeButtonEnabled(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return window.localStorage.getItem(THEME_BUTTON_STORAGE_KEY) !== "false";
  } catch {
    return true;
  }
}

type ThemeToggleButtonProps = {
  /** "sm" = 36px (mobile header), "md" = 42px (desktop header) */
  size?: "sm" | "md";
  onBeforeToggle?: () => void;
};

export function ThemeToggleButton({
  size = "md",
  onBeforeToggle,
}: ThemeToggleButtonProps) {
  const { resolvedTheme, setMode } = useAppTheme();
  const [enabled, setEnabled] = useState(true);

  useEffect(() => {
    const sync = () => setEnabled(readThemeButtonEnabled());
    queueMicrotask(sync);
    const handleStorage = (e: StorageEvent) => {
      if (e.key === THEME_BUTTON_STORAGE_KEY) sync();
    };
    window.addEventListener(THEME_BUTTON_CHANGE_EVENT, sync);
    window.addEventListener("storage", handleStorage);
    return () => {
      window.removeEventListener(THEME_BUTTON_CHANGE_EVENT, sync);
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

  if (!enabled) return null;

  const isDark = resolvedTheme === "dark";
  const nextTheme = isDark ? "light" : "dark";

  const handleClick = () => {
    onBeforeToggle?.();
    setMode(nextTheme);
  };

  const sizeClass = size === "sm" ? "h-9 w-9" : "h-[42px] w-[42px]";
  const iconClass = size === "sm" ? "h-4 w-4" : "h-[18px] w-[18px]";

  return (
    <motion.button
      type="button"
      onClick={handleClick}
      whileTap={{ scale: 0.88 }}
      whileHover={{ scale: 1.05 }}
      transition={{ type: "spring", stiffness: 460, damping: 24 }}
      aria-label={isDark ? "Switch to Light Mode" : "Switch to Dark Mode"}
      title={isDark ? "Switch to Light Mode" : "Switch to Dark Mode"}
      className={`relative ${sizeClass} rounded-full border flex items-center justify-center overflow-hidden cursor-pointer touch-manipulation shrink-0 transition-colors duration-200 ${
        isDark
          ? "bg-[#161C26] border-white/[0.1] hover:border-indigo-400/45 text-indigo-300 shadow-[0_2px_10px_-2px_rgba(0,0,0,0.45)]"
          : "bg-[#F8FAFC] lg:bg-white border-[#E2E8F0] hover:border-amber-300/90 text-amber-600 shadow-[0_2px_10px_-2px_rgba(15,23,42,0.05)]"
      }`}
    >
      {/* Subtle rotating ambient aura */}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 rounded-full transition-opacity duration-300 ${
          isDark
            ? "bg-[radial-gradient(circle_at_30%_25%,rgba(129,140,248,0.22),transparent_68%)]"
            : "bg-[radial-gradient(circle_at_30%_25%,rgba(251,191,36,0.24),transparent_68%)]"
        }`}
      />

      <AnimatePresence mode="wait" initial={false}>
        {isDark ? (
          <motion.span
            key="moon"
            initial={{ rotate: -80, scale: 0.45, opacity: 0 }}
            animate={{ rotate: 0, scale: 1, opacity: 1 }}
            exit={{ rotate: 80, scale: 0.45, opacity: 0 }}
            transition={{ type: "spring", stiffness: 380, damping: 22 }}
            className="relative z-10 flex items-center justify-center"
          >
            <Moon className={iconClass} />
          </motion.span>
        ) : (
          <motion.span
            key="sun"
            initial={{ rotate: 80, scale: 0.45, opacity: 0 }}
            animate={{ rotate: 0, scale: 1, opacity: 1 }}
            exit={{ rotate: -80, scale: 0.45, opacity: 0 }}
            transition={{ type: "spring", stiffness: 380, damping: 22 }}
            className="relative z-10 flex items-center justify-center"
          >
            <Sun className={iconClass} />
          </motion.span>
        )}
      </AnimatePresence>
    </motion.button>
  );
}
