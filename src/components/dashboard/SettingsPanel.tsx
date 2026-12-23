"use client";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import {
  AlertTriangle,
  BookOpen,
  Check,
  ChevronRight,
  Eye,
  EyeOff,
  Info,
  Loader2,
  Monitor,
  Moon,
  RotateCcw,
  Sun,
  Trash2,
  X,
} from "lucide-react";
import { PurchaseHistoryDrawer } from "./PurchaseHistoryDrawer";
import {
  deleteStudentAccountAction,
  verifyStudentPasswordForDeleteAction,
} from "@/app/app/profile-actions";
import { resetStudyProgressAction } from "@/app/app/progress-actions";
import { useOptionalStudentProfile } from "@/components/profile/StudentProfileContext";
import {
  QUICK_ACCESS_CHANGE_EVENT,
  QUICK_ACCESS_STORAGE_KEY,
  readQuickAccessEnabled,
} from "@/components/notes/FloatingNavMenu";
import {
  THEME_BUTTON_CHANGE_EVENT,
  THEME_BUTTON_STORAGE_KEY,
  readThemeButtonEnabled,
} from "@/components/theme/ThemeToggleButton";
import {
  useAppTheme,
  type AppThemeMode,
} from "@/components/theme/AppThemeProvider";
import { clearAllProgressOptimistic } from "@/lib/academic/progress-store";
import {
  useAppPreferences,
  type PdfReadingTint,
} from "@/lib/settings/preferences";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";

type DeleteStep = "password" | "confirm";

const APP_VERSION = `v${process.env.NEXT_PUBLIC_APP_VERSION || "0.1.0"}`;

const APPEARANCE_OPTIONS: ReadonlyArray<{
  mode: AppThemeMode;
  label: string;
  icon: typeof Sun;
}> = [
  { mode: "light", label: "Light Mode", icon: Sun },
  { mode: "dark", label: "Dark Mode", icon: Moon },
  { mode: "system", label: "System Default", icon: Monitor },
];

const APPEARANCE_LABELS: Record<AppThemeMode, string> = {
  light: "Light Mode",
  dark: "Dark Mode",
  system: "System Default",
};

const PDF_TINT_OPTIONS: ReadonlyArray<{
  tint: PdfReadingTint;
  label: string;
  swatchClass: string;
}> = [
  {
    tint: "white",
    label: "Crisp White",
    swatchClass: "bg-white border-slate-300",
  },
  {
    tint: "sepia",
    label: "Warm Paper",
    swatchClass: "bg-[#F6EBD4] border-amber-300",
  },
  {
    tint: "dark",
    label: "Dark Invert",
    swatchClass: "bg-[#161C26] border-slate-600",
  },
];

const PDF_TINT_LABELS: Record<PdfReadingTint, string> = {
  white: "Crisp White",
  sepia: "Warm Paper",
  dark: "Dark Invert",
};

function purgeLocalQonceptoStorage() {
  if (typeof window === "undefined") return;
  for (const storage of [window.localStorage, window.sessionStorage]) {
    try {
      const keysToDelete: string[] = [];
      for (let i = 0; i < storage.length; i++) {
        const key = storage.key(i);
        if (key && key.startsWith("qoncepto_")) {
          keysToDelete.push(key);
        }
      }
      for (const key of keysToDelete) {
        storage.removeItem(key);
      }
    } catch {
      // Ignore storage restrictions
    }
  }
}

function SettingSwitch({
  checked,
  label,
  onToggle,
}: {
  checked: boolean;
  label: string;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onToggle}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200 cursor-pointer touch-manipulation focus:outline-none focus:ring-2 focus:ring-[#5B4DFF]/25 ${
        checked ? "bg-[#5B4DFF]" : "bg-slate-200 dark:bg-slate-700"
      }`}
    >
      <span
        className={`inline-block h-4.5 w-4.5 rounded-full bg-white shadow-sm transition-transform duration-200 ${
          checked ? "translate-x-[22px]" : "translate-x-[3px]"
        }`}
      />
    </button>
  );
}

const ROW_TITLE_CLASS =
  "text-[13.5px] sm:text-[14px] font-bold tracking-[-0.015em] text-[#171B2A] dark:text-slate-100 leading-snug min-w-0 truncate";

function SettingRowCard({
  id,
  title,
  description,
  badge,
  control,
  extra,
  danger = false,
  tooltipPlacement = "top",
  hoveredId,
  tappedId,
  onHoverChange,
  onToggleTap,
  onRowClick,
}: {
  id: string;
  title: string;
  description: string;
  badge?: ReactNode;
  control: ReactNode;
  extra?: ReactNode;
  danger?: boolean;
  tooltipPlacement?: "top" | "bottom";
  hoveredId: string | null;
  tappedId: string | null;
  onHoverChange: (nextId: string | null) => void;
  onToggleTap: (id: string) => void;
  onRowClick?: () => void;
}) {
  const showDesktopTooltip = hoveredId === id;
  const showMobileHint = tappedId === id;

  return (
    <section
      role={onRowClick ? "button" : undefined}
      tabIndex={onRowClick ? 0 : undefined}
      onClick={onRowClick}
      onKeyDown={
        onRowClick
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onRowClick();
              }
            }
          : undefined
      }
      onMouseEnter={() => {
        if (
          typeof window !== "undefined" &&
          window.matchMedia("(hover: hover)").matches
        ) {
          onHoverChange(id);
        }
      }}
      onMouseLeave={() => {
        if (hoveredId === id) onHoverChange(null);
      }}
      className={`relative rounded-[16px] bg-white dark:bg-[#161C26] border px-3.5 py-3 sm:px-4 sm:py-3.5 shadow-[0_4px_16px_-8px_rgba(15,23,42,0.05)] dark:shadow-none transition-all ${
        onRowClick
          ? "cursor-pointer hover:bg-slate-50/70 dark:hover:bg-[#1B2230] active:scale-[0.995] touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5B4DFF]/35"
          : ""
      } ${
        danger
          ? "border-rose-200/75 dark:border-rose-500/25 hover:border-rose-300/90 dark:hover:border-rose-400/40"
          : "border-slate-200/85 dark:border-white/[0.08] hover:border-slate-300/90 dark:hover:border-white/[0.15]"
      }`}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
          <h2
            onClick={
              onRowClick
                ? undefined
                : () => {
                    if (
                      typeof window !== "undefined" &&
                      !window.matchMedia("(hover: hover)").matches
                    ) {
                      onToggleTap(id);
                    }
                  }
            }
            className={ROW_TITLE_CLASS}
          >
            {title}
          </h2>
          {badge}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleTap(id);
            }}
            aria-label={`About ${title}`}
            aria-expanded={showMobileHint}
            className={`sm:hidden inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full transition-colors cursor-pointer touch-manipulation ${
              showMobileHint
                ? "bg-[#EEF2FF] dark:bg-[#5B4DFF]/20 text-[#5B4DFF] dark:text-[#A5B4FC]"
                : "text-slate-400 dark:text-slate-500 active:text-[#5B4DFF]"
            }`}
          >
            <Info className="h-3.5 w-3.5" />
          </button>
        </div>

        {control}
      </div>

      {extra}

      {/* Phone / Touch: Subtle inline expandable description box (zero overflow) */}
      <AnimatePresence initial={false}>
        {showMobileHint && (
          <motion.div
            key={`${id}-mobile-hint`}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="sm:hidden overflow-hidden"
          >
            <p className="mt-2.5 rounded-[10px] bg-slate-50/95 dark:bg-[#11151C]/90 border border-slate-200/75 dark:border-white/[0.07] px-2.5 py-1.5 text-[11.5px] font-medium leading-snug text-[#475569] dark:text-slate-300">
              {description}
            </p>
          </motion.div>
        )}
      </AnimatePresence>

      {/* PC / Hover: Subtle floating description box (zero layout shift) */}
      <AnimatePresence>
        {showDesktopTooltip && (
          <motion.div
            key={`${id}-desktop-tip`}
            role="tooltip"
            initial={{
              opacity: 0,
              y: tooltipPlacement === "top" ? 4 : -4,
              scale: 0.98,
            }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{
              opacity: 0,
              y: tooltipPlacement === "top" ? 3 : -3,
              scale: 0.98,
            }}
            transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
            className={`pointer-events-none hidden sm:block absolute left-4 z-30 max-w-[360px] rounded-[11px] bg-white/95 dark:bg-[#1B2332]/96 backdrop-blur-md border border-slate-200/90 dark:border-white/[0.12] px-3 py-1.5 text-[11.5px] font-medium leading-snug text-[#334155] dark:text-slate-200 shadow-[0_12px_28px_-8px_rgba(15,23,42,0.16)] dark:shadow-[0_14px_30px_-8px_rgba(0,0,0,0.65)] ${
              tooltipPlacement === "top"
                ? "bottom-[calc(100%+6px)]"
                : "top-[calc(100%+6px)]"
            }`}
          >
            {description}
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}

export function SettingsPanel() {
  const router = useRouter();
  const profile = useOptionalStudentProfile();
  const { mode: themeMode, setMode: setThemeMode } = useAppTheme();
  const { prefs, updatePrefs } = useAppPreferences();

  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [pdfTintOpen, setPdfTintOpen] = useState(false);
  const [billingOpen, setBillingOpen] = useState(false);
  const [quickAccessEnabled, setQuickAccessEnabled] = useState(true);
  const [themeButtonEnabled, setThemeButtonEnabled] = useState(true);
  const [hoveredSettingId, setHoveredSettingId] = useState<string | null>(null);
  const [tappedSettingId, setTappedSettingId] = useState<string | null>(null);

  // Reset Study Progress state
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const [resetDoneNotice, setResetDoneNotice] = useState(false);

  // Delete Account state
  const [modalOpen, setModalOpen] = useState(false);
  const [step, setStep] = useState<DeleteStep>("password");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);

  useEffect(() => {
    const syncQuickAccess = () => setQuickAccessEnabled(readQuickAccessEnabled());
    const syncThemeButton = () => setThemeButtonEnabled(readThemeButtonEnabled());
    queueMicrotask(() => {
      syncQuickAccess();
      syncThemeButton();
    });
    const handleStorage = (e: StorageEvent) => {
      if (e.key === QUICK_ACCESS_STORAGE_KEY) syncQuickAccess();
      if (e.key === THEME_BUTTON_STORAGE_KEY) syncThemeButton();
    };
    window.addEventListener(QUICK_ACCESS_CHANGE_EVENT, syncQuickAccess);
    window.addEventListener(THEME_BUTTON_CHANGE_EVENT, syncThemeButton);
    window.addEventListener("storage", handleStorage);
    return () => {
      window.removeEventListener(QUICK_ACCESS_CHANGE_EVENT, syncQuickAccess);
      window.removeEventListener(THEME_BUTTON_CHANGE_EVENT, syncThemeButton);
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

  const toggleQuickAccess = () => {
    const next = !quickAccessEnabled;
    setQuickAccessEnabled(next);
    try {
      window.localStorage.setItem(QUICK_ACCESS_STORAGE_KEY, String(next));
      window.dispatchEvent(new Event(QUICK_ACCESS_CHANGE_EVENT));
    } catch {
      // Ignore storage restrictions
    }
  };

  const toggleThemeButton = () => {
    const next = !themeButtonEnabled;
    setThemeButtonEnabled(next);
    try {
      window.localStorage.setItem(THEME_BUTTON_STORAGE_KEY, String(next));
      window.dispatchEvent(new Event(THEME_BUTTON_CHANGE_EVENT));
    } catch {
      // Ignore storage restrictions
    }
  };

  const handleToggleTappedHint = (id: string) => {
    setTappedSettingId((prev) => (prev === id ? null : id));
  };

  useEffect(() => {
    if (!appearanceOpen && !pdfTintOpen && !resetModalOpen && !billingOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (appearanceOpen) setAppearanceOpen(false);
      if (pdfTintOpen) setPdfTintOpen(false);
      if (billingOpen) setBillingOpen(false);
      if (resetModalOpen && !resetBusy) setResetModalOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [appearanceOpen, pdfTintOpen, billingOpen, resetModalOpen, resetBusy]);

  const handleSelectTheme = (nextMode: AppThemeMode) => {
    setAppearanceOpen(false);
    if (nextMode === themeMode) return;
    window.setTimeout(() => {
      setThemeMode(nextMode);
    }, 150);
  };

  const handleConfirmResetProgress = async () => {
    if (resetBusy) return;
    setResetBusy(true);
    setResetError(null);
    try {
      const res = await resetStudyProgressAction();
      if (!res.ok) {
        setResetError(res.error || "Could not reset progress.");
        setResetBusy(false);
        return;
      }
      clearAllProgressOptimistic();
      setResetBusy(false);
      setResetModalOpen(false);
      setResetDoneNotice(true);
      router.refresh();
      window.setTimeout(() => setResetDoneNotice(false), 3000);
    } catch {
      setResetError("Network error while resetting progress.");
      setResetBusy(false);
    }
  };

  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSeconds]);

  const formatTimer = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m}:${String(s).padStart(2, "0")}`;
  };

  const openModal = () => {
    setStep("password");
    setPassword("");
    setShowPassword(false);
    setError(null);
    setModalOpen(true);
  };

  const closeModal = () => {
    if (busy) return;
    setModalOpen(false);
    setStep("password");
    setPassword("");
    setShowPassword(false);
    setError(null);
  };

  const handleVerifyPassword = async (e: FormEvent) => {
    e.preventDefault();
    if (!password.trim() || busy) return;
    setBusy(true);
    setError(null);

    try {
      const result = await verifyStudentPasswordForDeleteAction(password);
      if (!result.success) {
        if (result.retryAfterSeconds && result.retryAfterSeconds > 0) {
          setCooldownSeconds(result.retryAfterSeconds);
        }
        setError(result.error || "Incorrect password.");
        setBusy(false);
        return;
      }
      setCooldownSeconds(0);
      setBusy(false);
      setStep("confirm");
    } catch {
      setError("Network error while verifying password. Please try again.");
      setBusy(false);
    }
  };

  const handlePermanentDelete = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);

    try {
      const result = await deleteStudentAccountAction(password);
      if (!result.success) {
        if (result.retryAfterSeconds && result.retryAfterSeconds > 0) {
          setCooldownSeconds(result.retryAfterSeconds);
          setStep("password");
        }
        setError(result.error || "Could not delete your account.");
        setBusy(false);
        return;
      }

      try {
        const supabase = createBrowserSupabaseClient();
        await supabase.auth.signOut({ scope: "local" });
      } catch {
        // Ignore local sign-out failure after server deletion
      }

      purgeLocalQonceptoStorage();
      router.replace("/sign-in");
      router.refresh();
    } catch {
      setError("Network error while deleting your account. Please try again.");
      setBusy(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col gap-3 sm:gap-3.5 pb-4 max-w-2xl">
      <h1 className="text-[24px] font-extrabold tracking-[-0.025em] text-[#171B2A] dark:text-slate-100 leading-tight">
        Settings
      </h1>

      {/* 1. Appearance [Beta] */}
      <SettingRowCard
        id="appearance"
        title="Appearance"
        description="Change themes to Light/Dark or, your System Default."
        tooltipPlacement="bottom"
        hoveredId={hoveredSettingId}
        tappedId={tappedSettingId}
        onHoverChange={setHoveredSettingId}
        onToggleTap={handleToggleTappedHint}
        onRowClick={() => setAppearanceOpen(true)}
        badge={
          <span className="inline-flex items-center rounded-full bg-[#EEF2FF] dark:bg-[#5B4DFF]/20 border border-[#5B4DFF]/20 dark:border-[#5B4DFF]/40 px-1.5 py-0.5 font-mono text-[9.5px] font-bold uppercase tracking-wider text-[#5B4DFF] dark:text-[#A5B4FC] leading-none shrink-0">
            Beta
          </span>
        }
        control={
          <span className="shrink-0 inline-flex items-center gap-1.5 text-[12px] font-medium text-[#64748B] dark:text-slate-400">
            {themeMode === "dark" ? (
              <Moon className="h-3.5 w-3.5 text-[#5B4DFF] dark:text-[#A5B4FC] shrink-0" />
            ) : themeMode === "system" ? (
              <Monitor className="h-3.5 w-3.5 text-[#5B4DFF] dark:text-[#A5B4FC] shrink-0" />
            ) : (
              <Sun className="h-3.5 w-3.5 text-amber-500 shrink-0" />
            )}
            <span>{APPEARANCE_LABELS[themeMode]}</span>
            <ChevronRight
              aria-hidden="true"
              className="h-4 w-4 text-slate-400 dark:text-slate-500 shrink-0"
            />
          </span>
        }
      />

      {/* 2. Theme Switcher Button */}
      <SettingRowCard
        id="theme-button"
        title="Theme Quick-Switch button"
        description="Show or hide the circular quick theme button beside the notification bell."
        hoveredId={hoveredSettingId}
        tappedId={tappedSettingId}
        onHoverChange={setHoveredSettingId}
        onToggleTap={handleToggleTappedHint}
        control={
          <SettingSwitch
            checked={themeButtonEnabled}
            label="Toggle Theme Switcher Button"
            onToggle={toggleThemeButton}
          />
        }
      />

      {/* 3. PDF Reading Tint */}
      <SettingRowCard
        id="pdf-tint"
        title="PDF Reading Tint"
        description="Give your eyes comfort by switching the background colour of your notes to Light, Warm Paper, or Dark Mode."
        hoveredId={hoveredSettingId}
        tappedId={tappedSettingId}
        onHoverChange={setHoveredSettingId}
        onToggleTap={handleToggleTappedHint}
        control={
          <button
            type="button"
            onClick={() => setPdfTintOpen(true)}
            aria-haspopup="dialog"
            aria-expanded={pdfTintOpen}
            className="shrink-0 inline-flex items-center gap-1.5 rounded-[10px] sm:rounded-[12px] border border-slate-200/90 dark:border-white/[0.1] bg-[#F8FAFC] dark:bg-[#1C2432] hover:bg-slate-100 dark:hover:bg-[#232D3E] active:scale-[0.98] px-3 py-1.5 sm:px-3.5 sm:py-2 text-[11.5px] sm:text-xs font-semibold text-[#171B2A] dark:text-slate-100 transition-all cursor-pointer touch-manipulation"
          >
            <BookOpen className="h-3.5 w-3.5 text-[#5B4DFF] dark:text-[#A5B4FC] shrink-0" />
            <span>{PDF_TINT_LABELS[prefs.pdfTint]}</span>
            <ChevronRight className="h-3.5 w-3.5 text-slate-400 shrink-0" />
          </button>
        }
      />

      {/* 4. Reduce Motion */}
      <SettingRowCard
        id="reduce-motion"
        title="Reduce Motion"
        description="Minimize page transitions, spring animations, and hover motion effects for old devices."
        hoveredId={hoveredSettingId}
        tappedId={tappedSettingId}
        onHoverChange={setHoveredSettingId}
        onToggleTap={handleToggleTappedHint}
        control={
          <SettingSwitch
            checked={prefs.reduceMotion}
            label="Toggle Reduce Motion"
            onToggle={() =>
              updatePrefs((p) => ({ ...p, reduceMotion: !p.reduceMotion }))
            }
          />
        }
      />

      {/* 5. Quick Access Sidebar */}
      <SettingRowCard
        id="quick-access"
        title="Quick Access Sidebar"
        description="Show or hide the floating edge menu for fast navigation across pages."
        hoveredId={hoveredSettingId}
        tappedId={tappedSettingId}
        onHoverChange={setHoveredSettingId}
        onToggleTap={handleToggleTappedHint}
        control={
          <SettingSwitch
            checked={quickAccessEnabled}
            label="Toggle Quick Access Sidebar"
            onToggle={toggleQuickAccess}
          />
        }
      />

      {/* 6. Video Playback Resume */}
      <SettingRowCard
        id="video-resume"
        title="Video Playback Resume"
        description="Automatically remember and resume lectures from where you paused."
        hoveredId={hoveredSettingId}
        tappedId={tappedSettingId}
        onHoverChange={setHoveredSettingId}
        onToggleTap={handleToggleTappedHint}
        control={
          <SettingSwitch
            checked={prefs.videoResume}
            label="Toggle Video Playback Resume"
            onToggle={() =>
              updatePrefs((p) => ({ ...p, videoResume: !p.videoResume }))
            }
          />
        }
      />

      {/* 7. Live Batch Broadcasts (Master Toggle + Category Chips) */}
      <SettingRowCard
        id="batch-broadcasts"
        title="Live Batch Broadcasts"
        description="Receive live alerts when new notes, videos, or PYQs are uploaded."
        hoveredId={hoveredSettingId}
        tappedId={tappedSettingId}
        onHoverChange={setHoveredSettingId}
        onToggleTap={handleToggleTappedHint}
        control={
          <SettingSwitch
            checked={prefs.broadcasts.enabled}
            label="Toggle Live Batch Broadcasts"
            onToggle={() =>
              updatePrefs((p) => ({
                ...p,
                broadcasts: { ...p.broadcasts, enabled: !p.broadcasts.enabled },
              }))
            }
          />
        }
        extra={
          prefs.broadcasts.enabled ? (
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100 dark:border-white/[0.06]">
              {(
                [
                  { key: "notes", label: "Chapter Notes" },
                  { key: "video", label: "Video Lectures" },
                  { key: "pyqsPpts", label: "PYQs / PPTs" },
                ] as const
              ).map((cat) => {
                const active = prefs.broadcasts[cat.key];
                return (
                  <button
                    key={cat.key}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      updatePrefs((p) => ({
                        ...p,
                        broadcasts: {
                          ...p.broadcasts,
                          [cat.key]: !p.broadcasts[cat.key],
                        },
                      }))
                    }
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-all cursor-pointer touch-manipulation ${
                      active
                        ? "bg-[#EEF2FF] dark:bg-[#5B4DFF]/20 border-[#5B4DFF]/35 dark:border-[#5B4DFF]/50 text-[#5B4DFF] dark:text-[#A5B4FC]"
                        : "bg-slate-50 dark:bg-white/[0.04] border-slate-200/80 dark:border-white/[0.08] text-slate-500 dark:text-slate-400"
                    }`}
                  >
                    {active && <Check className="h-3 w-3 stroke-[2.5]" />}
                    <span>{cat.label}</span>
                  </button>
                );
              })}
            </div>
          ) : null
        }
      />

      {/* 8. Billing & Purchases (Read-Only) */}
      <SettingRowCard
        id="purchase-history"
        title="Billing & Purchases"
        description="View your active purchased batches, expiry dates, and downloadable payment receipts."
        hoveredId={hoveredSettingId}
        tappedId={tappedSettingId}
        onHoverChange={setHoveredSettingId}
        onToggleTap={handleToggleTappedHint}
        onRowClick={() => setBillingOpen(true)}
        control={
          <ChevronRight
            aria-hidden="true"
            className="h-4 w-4 text-slate-400 dark:text-slate-500 shrink-0"
          />
        }
      />

      {/* Sensitive Operations — Reset Study Progress & Delete Account */}
      <SettingRowCard
        id="reset-progress"
        title="Reset Study Progress"
        description="Clear all completed notes and lecture checkmarks to start fresh."
        danger
        hoveredId={hoveredSettingId}
        tappedId={tappedSettingId}
        onHoverChange={setHoveredSettingId}
        onToggleTap={handleToggleTappedHint}
        badge={
          resetDoneNotice ? (
            <span className="inline-flex items-center rounded-full bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200/80 dark:border-emerald-500/30 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 shrink-0">
              Cleared
            </span>
          ) : undefined
        }
        control={
          <button
            type="button"
            onClick={() => {
              setResetError(null);
              setResetModalOpen(true);
            }}
            className="shrink-0 inline-flex items-center gap-1.5 rounded-[10px] sm:rounded-[12px] border border-rose-200 dark:border-rose-500/35 bg-rose-50 dark:bg-rose-500/15 hover:bg-rose-100/80 dark:hover:bg-rose-500/25 active:scale-[0.98] px-3 py-1.5 sm:px-3.5 sm:py-2 text-[11.5px] sm:text-xs font-semibold text-rose-700 dark:text-rose-300 transition-all cursor-pointer touch-manipulation"
          >
            <RotateCcw className="h-3.5 w-3.5 shrink-0" />
            <span className="sm:hidden">Reset</span>
            <span className="hidden sm:inline">Reset Progress</span>
          </button>
        }
      />

      <SettingRowCard
        id="delete-account"
        title="Delete Account"
        description="Permanently delete all your datas and remove your access to Qoncepto."
        danger
        hoveredId={hoveredSettingId}
        tappedId={tappedSettingId}
        onHoverChange={setHoveredSettingId}
        onToggleTap={handleToggleTappedHint}
        control={
          <button
            type="button"
            onClick={openModal}
            className="shrink-0 inline-flex items-center gap-1.5 rounded-[10px] sm:rounded-[12px] border border-rose-200 dark:border-rose-500/35 bg-rose-50 dark:bg-rose-500/15 hover:bg-rose-100/80 dark:hover:bg-rose-500/25 active:scale-[0.98] px-3 py-1.5 sm:px-3.5 sm:py-2 text-[11.5px] sm:text-xs font-semibold text-rose-700 dark:text-rose-300 transition-all cursor-pointer touch-manipulation"
          >
            <Trash2 className="h-3.5 w-3.5 shrink-0" />
            <span className="sm:hidden">Delete</span>
            <span className="hidden sm:inline">Delete Account</span>
          </button>
        }
      />

      {/* Quick Links & App Version */}
      <footer className="pt-2 px-1 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-[11.5px] text-[#64748B] dark:text-slate-400">
        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5">
          <Link
            href="/privacy"
            className="font-medium hover:text-[#171B2A] dark:hover:text-slate-100 transition-colors"
          >
            Privacy Policy
          </Link>
          <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
            ·
          </span>
          <Link
            href="/refund-policy"
            className="font-medium hover:text-[#171B2A] dark:hover:text-slate-100 transition-colors"
          >
            Refund Policy
          </Link>
          <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
            ·
          </span>
          <Link
            href="/terms"
            className="font-medium hover:text-[#171B2A] dark:hover:text-slate-100 transition-colors"
          >
            Terms
          </Link>
        </div>
        <span className="font-mono text-[11px] font-semibold text-slate-400 dark:text-slate-500 tabular-nums">
          Qoncepto {APP_VERSION}
        </span>
      </footer>

      {/* Read-Only Purchase History & Receipts Slide-Over Drawer */}
      <PurchaseHistoryDrawer
        open={billingOpen}
        onClose={() => setBillingOpen(false)}
      />

      {/* Floating Liquid Glass Appearance Mode Picker */}
      <AnimatePresence>
        {appearanceOpen && (
          <motion.div
            key="appearance-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => setAppearanceOpen(false)}
            aria-hidden="true"
            className="fixed inset-0 z-[65] bg-slate-950/25 dark:bg-black/50 backdrop-blur-[2px]"
          />
        )}

        {appearanceOpen && (
          <div className="fixed inset-0 z-[70] pointer-events-none flex items-center justify-center p-4">
            <motion.div
              key="appearance-dialog"
              role="dialog"
              aria-modal="true"
              aria-labelledby="appearance-dialog-heading"
              initial={{ opacity: 0, scale: 0.93, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 8 }}
              transition={{
                type: "spring",
                stiffness: 420,
                damping: 30,
                mass: 0.78,
              }}
              className="qoncepto-liquid-glass pointer-events-auto relative w-full max-w-[360px] overflow-hidden rounded-[24px] p-4 sm:p-5 text-[#171B2A] dark:text-slate-100"
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-white dark:via-white/30 to-transparent"
              />

              <div className="flex items-center justify-between gap-3 pb-3 mb-3 border-b border-slate-900/[0.08] dark:border-white/[0.09]">
                <div className="flex items-center gap-2 min-w-0">
                  <h3
                    id="appearance-dialog-heading"
                    className="text-[15px] font-extrabold tracking-[-0.015em] text-[#171B2A] dark:text-slate-100"
                  >
                    Appearance
                  </h3>
                  <span className="inline-flex items-center rounded-full bg-[#EEF2FF] dark:bg-[#5B4DFF]/25 border border-[#5B4DFF]/20 dark:border-[#5B4DFF]/40 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-[#5B4DFF] dark:text-[#A5B4FC] leading-none">
                    Beta
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setAppearanceOpen(false)}
                  aria-label="Close appearance options"
                  className="h-7 w-7 shrink-0 rounded-full bg-white/80 dark:bg-white/10 border border-slate-200/80 dark:border-white/15 text-slate-600 dark:text-slate-300 hover:text-[#171B2A] dark:hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              <div
                className="flex flex-col gap-2"
                role="radiogroup"
                aria-label="Theme mode"
              >
                {APPEARANCE_OPTIONS.map((option) => {
                  const Icon = option.icon;
                  const isSelected = themeMode === option.mode;
                  return (
                    <button
                      key={option.mode}
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      onClick={() => handleSelectTheme(option.mode)}
                      className={`w-full flex items-center justify-between gap-3 rounded-[16px] border px-3.5 py-3 text-left transition-all cursor-pointer touch-manipulation ${
                        isSelected
                          ? "bg-[#EEF2FF]/90 dark:bg-[#5B4DFF]/20 border-[#5B4DFF]/45 dark:border-[#5B4DFF]/60 shadow-xs"
                          : "bg-white/75 dark:bg-white/[0.04] border-slate-200/75 dark:border-white/[0.08] hover:bg-white dark:hover:bg-white/[0.08]"
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] transition-colors ${
                            isSelected
                              ? "bg-[#5B4DFF] text-white"
                              : "bg-slate-100/90 dark:bg-white/[0.08] text-slate-700 dark:text-slate-200"
                          }`}
                        >
                          <Icon className="h-4 w-4" />
                        </span>
                        <p className="text-[13.5px] font-bold text-[#171B2A] dark:text-slate-100 leading-tight truncate">
                          {option.label}
                        </p>
                      </div>

                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors ${
                          isSelected
                            ? "border-[#5B4DFF] bg-[#5B4DFF] text-white"
                            : "border-slate-300 dark:border-slate-600"
                        }`}
                      >
                        {isSelected && (
                          <Check className="h-3 w-3" strokeWidth={3} />
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Floating PDF View Mode Picker */}
      <AnimatePresence>
        {pdfTintOpen && (
          <motion.div
            key="pdf-tint-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => setPdfTintOpen(false)}
            aria-hidden="true"
            className="fixed inset-0 z-[65] bg-slate-950/25 dark:bg-black/50 backdrop-blur-[2px]"
          />
        )}

        {pdfTintOpen && (
          <div className="fixed inset-0 z-[70] pointer-events-none flex items-center justify-center p-4">
            <motion.div
              key="pdf-tint-dialog"
              role="dialog"
              aria-modal="true"
              aria-labelledby="pdf-tint-dialog-heading"
              initial={{ opacity: 0, scale: 0.93, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 8 }}
              transition={{
                type: "spring",
                stiffness: 420,
                damping: 30,
                mass: 0.78,
              }}
              className="qoncepto-liquid-glass pointer-events-auto relative w-full max-w-[360px] overflow-hidden rounded-[24px] p-4 sm:p-5 text-[#171B2A] dark:text-slate-100"
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-white dark:via-white/30 to-transparent"
              />

              <div className="flex items-center justify-between gap-3 pb-3 mb-3 border-b border-slate-900/[0.08] dark:border-white/[0.09]">
                <h3
                  id="pdf-tint-dialog-heading"
                  className="text-[15px] font-extrabold tracking-[-0.015em] text-[#171B2A] dark:text-slate-100"
                >
                  PDF View Mode
                </h3>

                <button
                  type="button"
                  onClick={() => setPdfTintOpen(false)}
                  aria-label="Close PDF tint options"
                  className="h-7 w-7 shrink-0 rounded-full bg-white/80 dark:bg-white/10 border border-slate-200/80 dark:border-white/15 text-slate-600 dark:text-slate-300 hover:text-[#171B2A] dark:hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              <div
                className="flex flex-col gap-2"
                role="radiogroup"
                aria-label="PDF reading tint"
              >
                {PDF_TINT_OPTIONS.map((option) => {
                  const isSelected = prefs.pdfTint === option.tint;
                  return (
                    <button
                      key={option.tint}
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      onClick={() => {
                        updatePrefs((p) => ({ ...p, pdfTint: option.tint }));
                        setPdfTintOpen(false);
                      }}
                      className={`w-full flex items-center justify-between gap-3 rounded-[16px] border px-3.5 py-3 text-left transition-all cursor-pointer touch-manipulation ${
                        isSelected
                          ? "bg-[#EEF2FF]/90 dark:bg-[#5B4DFF]/20 border-[#5B4DFF]/45 dark:border-[#5B4DFF]/60 shadow-xs"
                          : "bg-white/75 dark:bg-white/[0.04] border-slate-200/75 dark:border-white/[0.08] hover:bg-white dark:hover:bg-white/[0.08]"
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          aria-hidden="true"
                          className={`h-7 w-7 shrink-0 rounded-full border shadow-2xs ${option.swatchClass}`}
                        />
                        <p className="text-[13.5px] font-bold text-[#171B2A] dark:text-slate-100 leading-tight truncate">
                          {option.label}
                        </p>
                      </div>

                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors ${
                          isSelected
                            ? "border-[#5B4DFF] bg-[#5B4DFF] text-white"
                            : "border-slate-300 dark:border-slate-600"
                        }`}
                      >
                        {isSelected && (
                          <Check className="h-3 w-3" strokeWidth={3} />
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Simple Reset Study Progress Confirmation Modal */}
      <AnimatePresence>
        {resetModalOpen && (
          <motion.div
            key="reset-progress-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={() => !resetBusy && setResetModalOpen(false)}
            className="fixed inset-0 z-[70] bg-slate-950/30 dark:bg-black/55 backdrop-blur-[3px] flex items-center justify-center p-4"
          >
            <motion.div
              key="reset-progress-dialog"
              role="dialog"
              aria-modal="true"
              aria-labelledby="reset-progress-heading"
              initial={{ opacity: 0, scale: 0.93, y: 14 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              transition={{
                type: "spring",
                stiffness: 400,
                damping: 30,
                mass: 0.8,
              }}
              onClick={(e) => e.stopPropagation()}
              className="qoncepto-liquid-glass relative w-full max-w-[380px] overflow-hidden rounded-[24px] p-5 text-[#171B2A] dark:text-slate-100"
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-white dark:via-white/30 to-transparent"
              />

              <div className="flex items-start gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] bg-rose-100/90 dark:bg-rose-500/20 text-rose-600 dark:text-rose-400">
                  <RotateCcw className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <h3
                    id="reset-progress-heading"
                    className="text-[15px] font-extrabold tracking-[-0.015em] text-[#171B2A] dark:text-slate-100 leading-tight"
                  >
                    Reset study progress?
                  </h3>
                  <p className="mt-1.5 text-[12.5px] leading-relaxed text-[#334155] dark:text-slate-300">
                    All completed unit checkmarks across your subjects will be
                    cleared so you can start a fresh revision pass.
                  </p>
                </div>
              </div>

              {resetError && (
                <p className="mt-3 text-xs font-semibold text-rose-600 dark:text-rose-400">
                  {resetError}
                </p>
              )}

              <div className="mt-5 flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={resetBusy}
                  onClick={() => setResetModalOpen(false)}
                  className="rounded-[12px] bg-white/85 dark:bg-white/10 hover:bg-white dark:hover:bg-white/15 border border-slate-200/90 dark:border-white/15 px-4 py-2 text-xs font-semibold text-[#171B2A] dark:text-slate-100 transition-colors cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={resetBusy}
                  onClick={() => void handleConfirmResetProgress()}
                  className="inline-flex items-center gap-1.5 rounded-[12px] bg-rose-600 hover:bg-rose-700 disabled:bg-rose-400 px-4 py-2 text-xs font-bold text-white shadow-xs transition-all cursor-pointer disabled:cursor-not-allowed"
                >
                  {resetBusy ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Resetting...</span>
                    </>
                  ) : (
                    <span>Reset Progress</span>
                  )}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 2-Step Liquid Glass Delete Account Confirmation Modal */}
      <AnimatePresence>
        {modalOpen && (
          <motion.div
            key="delete-account-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={closeModal}
            className="fixed inset-0 z-[70] bg-slate-950/30 dark:bg-black/55 backdrop-blur-[3px] flex items-center justify-center p-4"
          >
            <motion.div
              key="delete-account-dialog"
              role="dialog"
              aria-modal="true"
              aria-labelledby="delete-account-heading"
              initial={{ opacity: 0, scale: 0.93, y: 14 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              transition={{
                type: "spring",
                stiffness: 400,
                damping: 30,
                mass: 0.8,
              }}
              onClick={(e) => e.stopPropagation()}
              className="qoncepto-liquid-glass relative w-full max-w-[390px] sm:max-w-md overflow-hidden rounded-[24px] p-5 sm:p-6 text-[#171B2A] dark:text-slate-100"
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-white dark:via-white/30 to-transparent"
              />

              <AnimatePresence mode="wait" initial={false}>
                {step === "password" ? (
                  <motion.form
                    key="step-password"
                    onSubmit={(e) => void handleVerifyPassword(e)}
                    initial={{ x: -16, opacity: 0 }}
                    animate={{ x: 0, opacity: 1 }}
                    exit={{ x: -20, opacity: 0 }}
                    transition={{ duration: 0.16, ease: "easeOut" }}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-[12px] bg-rose-100/90 dark:bg-rose-500/20 text-rose-600 dark:text-rose-400">
                          <AlertTriangle className="h-[18px] w-[18px] sm:h-5 sm:w-5" />
                        </div>
                        <div className="min-w-0">
                          <h3
                            id="delete-account-heading"
                            className="text-[15px] sm:text-[16px] font-extrabold tracking-[-0.015em] text-[#171B2A] dark:text-slate-100 leading-tight"
                          >
                            Permanently delete account?
                          </h3>
                          {profile?.student.email && (
                            <p className="mt-0.5 font-mono text-[11px] font-medium text-[#334155] dark:text-slate-400 truncate">
                              {profile.student.email}
                            </p>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={busy}
                        onClick={closeModal}
                        aria-label="Close confirmation dialog"
                        className="h-8 w-8 shrink-0 rounded-full bg-white/75 dark:bg-white/10 border border-slate-200/80 dark:border-white/15 text-slate-600 dark:text-slate-300 hover:text-[#171B2A] dark:hover:text-white flex items-center justify-center transition-colors cursor-pointer disabled:opacity-40"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>

                    <p className="mt-3.5 text-[12.5px] sm:text-[13px] leading-relaxed text-[#334155] dark:text-slate-300">
                      Your login account, profile picture, active sessions, and
                      any purchased batch access will be permanently removed and
                      cannot be recovered.
                    </p>

                    <div className="mt-4">
                      <label
                        htmlFor="delete-account-password"
                        className="block text-xs font-semibold text-[#171B2A] dark:text-slate-200"
                      >
                        Enter your account password
                      </label>
                      <div className="relative mt-1.5">
                        <input
                          id="delete-account-password"
                          type={showPassword ? "text" : "password"}
                          autoComplete="current-password"
                          disabled={busy}
                          value={password}
                          onChange={(e) => {
                            setPassword(e.target.value);
                            if (error) setError(null);
                          }}
                          placeholder="Account password"
                          className="w-full rounded-[12px] bg-white/85 dark:bg-[#0C1014]/80 border border-slate-200 dark:border-white/15 focus:border-rose-400 focus:outline-none focus:ring-2 focus:ring-rose-200/70 dark:focus:ring-rose-500/30 pl-3.5 pr-10 py-2.5 text-xs sm:text-[13px] font-medium text-[#171B2A] dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 transition-all"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          aria-label={
                            showPassword ? "Hide password" : "Show password"
                          }
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 h-7 w-7 flex items-center justify-center text-slate-500 dark:text-slate-400 hover:text-[#171B2A] dark:hover:text-white cursor-pointer"
                        >
                          {showPassword ? (
                            <EyeOff className="h-4 w-4" />
                          ) : (
                            <Eye className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    {(error || cooldownSeconds > 0) && (
                      <p className="mt-2 text-xs font-semibold text-rose-600 dark:text-rose-400 tabular-nums">
                        {cooldownSeconds > 0
                          ? `Too many wrong attempts. Try again in ${formatTimer(cooldownSeconds)}.`
                          : error}
                      </p>
                    )}

                    <div className="mt-5 flex items-center justify-end gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={closeModal}
                        className="rounded-[12px] bg-white/85 dark:bg-white/10 hover:bg-white dark:hover:bg-white/15 border border-slate-200/90 dark:border-white/15 px-4 py-2 text-xs font-semibold text-[#171B2A] dark:text-slate-100 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={!password.trim() || busy || cooldownSeconds > 0}
                        className="inline-flex items-center gap-1.5 rounded-[12px] bg-rose-600 hover:bg-rose-700 disabled:bg-rose-300 dark:disabled:bg-rose-900/50 px-4 py-2 text-xs font-bold text-white shadow-xs transition-all cursor-pointer disabled:cursor-not-allowed tabular-nums"
                      >
                        {busy ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            <span>Verifying...</span>
                          </>
                        ) : cooldownSeconds > 0 ? (
                          <span>Wait {formatTimer(cooldownSeconds)}</span>
                        ) : (
                          <span>Continue</span>
                        )}
                      </button>
                    </div>
                  </motion.form>
                ) : (
                  <motion.div
                    key="step-confirm"
                    initial={{ x: 20, opacity: 0 }}
                    animate={{ x: 0, opacity: 1 }}
                    exit={{ x: 20, opacity: 0 }}
                    transition={{ duration: 0.16, ease: "easeOut" }}
                  >
                    <div className="flex items-start gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-rose-100/90 dark:bg-rose-500/20 text-rose-600 dark:text-rose-400">
                        <AlertTriangle className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <h3
                          id="delete-account-heading"
                          className="text-[15.5px] sm:text-[16px] font-extrabold tracking-[-0.015em] text-[#171B2A] dark:text-slate-100 leading-tight"
                        >
                          Are you sure?
                        </h3>
                        <p className="mt-1.5 text-[12.5px] sm:text-[13px] leading-relaxed text-[#334155] dark:text-slate-300">
                          This operation is irreversible. Your account will be
                          permanently deleted right away and cannot be restored.
                        </p>
                      </div>
                    </div>

                    {error && (
                      <p className="mt-3 text-xs font-semibold text-rose-600 dark:text-rose-400">
                        {error}
                      </p>
                    )}

                    <div className="mt-5 flex items-center justify-end gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={closeModal}
                        className="rounded-[12px] bg-white/85 dark:bg-white/10 hover:bg-white dark:hover:bg-white/15 border border-slate-200/90 dark:border-white/15 px-4 py-2 text-xs font-semibold text-[#171B2A] dark:text-slate-100 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        No
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handlePermanentDelete()}
                        className="inline-flex items-center gap-1.5 rounded-[12px] bg-rose-600 hover:bg-rose-700 disabled:bg-rose-400 px-4 py-2 text-xs font-bold text-white shadow-xs transition-all cursor-pointer disabled:cursor-not-allowed"
                      >
                        {busy ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            <span>Deleting...</span>
                          </>
                        ) : (
                          <span>Go for it</span>
                        )}
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
