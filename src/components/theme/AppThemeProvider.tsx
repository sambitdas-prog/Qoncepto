"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { MotionConfig } from "motion/react";
import { useAppPreferences } from "@/lib/settings/preferences";

export const APP_THEME_STORAGE_KEY = "qoncepto_theme_mode";

export type AppThemeMode = "light" | "dark" | "system";
export type ResolvedAppTheme = "light" | "dark";

type AppThemeContextValue = {
  mode: AppThemeMode;
  resolvedTheme: ResolvedAppTheme;
  setMode: (nextMode: AppThemeMode) => void;
};

const AppThemeContext = createContext<AppThemeContextValue | null>(null);

function isValidThemeMode(value: unknown): value is AppThemeMode {
  return value === "light" || value === "dark" || value === "system";
}

function readStoredThemeMode(): AppThemeMode {
  if (typeof window === "undefined") return "light";
  try {
    const raw = window.localStorage.getItem(APP_THEME_STORAGE_KEY);
    return isValidThemeMode(raw) ? raw : "light";
  } catch {
    return "light";
  }
}

function resolveTheme(mode: AppThemeMode): ResolvedAppTheme {
  if (mode === "dark") return "dark";
  if (mode === "system" && typeof window !== "undefined") {
    return window.matchMedia("(prefers-color-scheme: dark)").matches
      ? "dark"
      : "light";
  }
  return "light";
}

function applyAppThemeToDom(resolved: ResolvedAppTheme) {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.appTheme = resolved;
}

type ViewTransitionDocument = Document & {
  startViewTransition?: (callback: () => void) => { finished: Promise<void> };
};

export function AppThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<AppThemeMode>("light");
  const [resolvedTheme, setResolvedTheme] = useState<ResolvedAppTheme>("light");
  const { prefs } = useAppPreferences();
  const reduceMotion = prefs.reduceMotion;

  useEffect(() => {
    if (typeof document === "undefined") return;
    if (reduceMotion) {
      document.documentElement.dataset.reduceMotion = "true";
    } else {
      delete document.documentElement.dataset.reduceMotion;
    }
    return () => {
      delete document.documentElement.dataset.reduceMotion;
    };
  }, [reduceMotion]);

  const transitionTheme = useCallback(
    (nextMode: AppThemeMode, animate: boolean) => {
      const nextResolved = resolveTheme(nextMode);
      const currentResolved =
        typeof document !== "undefined" &&
        document.documentElement.dataset.appTheme === "dark"
          ? "dark"
          : "light";

      const commit = () => {
        applyAppThemeToDom(nextResolved);
        setModeState(nextMode);
        setResolvedTheme(nextResolved);
      };

      if (!animate || nextResolved === currentResolved || typeof document === "undefined") {
        commit();
        return;
      }

      const prefersReducedMotion =
        reduceMotion ||
        (typeof window !== "undefined" &&
          window.matchMedia("(prefers-reduced-motion: reduce)").matches);
      const doc = document as ViewTransitionDocument;

      if (!prefersReducedMotion && typeof doc.startViewTransition === "function") {
        document.documentElement.dataset.themeTransition = "shutter";
        const transition = doc.startViewTransition(() => {
          commit();
        });
        transition.finished
          .catch(() => {})
          .finally(() => {
            delete document.documentElement.dataset.themeTransition;
          });
        return;
      }

      commit();
    },
    [reduceMotion]
  );

  // Hydrate persisted mode after mount and clean up attribute when leaving `/app/*`
  useEffect(() => {
    const syncFromStorage = () => {
      const stored = readStoredThemeMode();
      const resolved = resolveTheme(stored);
      applyAppThemeToDom(resolved);
      setModeState(stored);
      setResolvedTheme(resolved);
    };

    applyAppThemeToDom(resolveTheme(readStoredThemeMode()));
    queueMicrotask(syncFromStorage);

    const handleStorage = (e: StorageEvent) => {
      if (e.key === APP_THEME_STORAGE_KEY) {
        syncFromStorage();
      }
    };

    window.addEventListener("storage", handleStorage);
    return () => {
      window.removeEventListener("storage", handleStorage);
      delete document.documentElement.dataset.appTheme;
      delete document.documentElement.dataset.themeTransition;
    };
  }, []);

  // Follow OS theme changes live when "System Default" is selected
  useEffect(() => {
    if (mode !== "system" || typeof window === "undefined") return;
    const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
    const handleMediaChange = () => {
      transitionTheme("system", true);
    };
    mediaQuery.addEventListener("change", handleMediaChange);
    return () => mediaQuery.removeEventListener("change", handleMediaChange);
  }, [mode, transitionTheme]);

  const setMode = useCallback(
    (nextMode: AppThemeMode) => {
      try {
        window.localStorage.setItem(APP_THEME_STORAGE_KEY, nextMode);
      } catch {
        // Ignore storage restrictions
      }
      transitionTheme(nextMode, true);
    },
    [transitionTheme]
  );

  const value = useMemo<AppThemeContextValue>(
    () => ({ mode, resolvedTheme, setMode }),
    [mode, resolvedTheme, setMode]
  );

  return (
    <MotionConfig reducedMotion={reduceMotion ? "always" : "user"}>
      <AppThemeContext.Provider value={value}>
        {children}
      </AppThemeContext.Provider>
    </MotionConfig>
  );
}

export function useAppTheme(): AppThemeContextValue {
  const ctx = useContext(AppThemeContext);
  if (!ctx) {
    return {
      mode: "light",
      resolvedTheme: "light",
      setMode: () => {},
    };
  }
  return ctx;
}
