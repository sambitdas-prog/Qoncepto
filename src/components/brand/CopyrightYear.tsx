"use client";

import { useEffect, useState } from "react";

const ONE_DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Renders the current calendar year and automatically rolls over at the exact
 * stroke of New Year midnight (Dec 31 23:59:59 -> Jan 1 00:00:00) without any
 * rebuild, redeploy, or polling overhead.
 */
export function CopyrightYear() {
  const [year, setYear] = useState<number>(() => new Date().getFullYear());

  useEffect(() => {
    let timerId: number | null = null;

    const syncAndSchedule = () => {
      const now = new Date();
      const currentYear = now.getFullYear();
      setYear((prev) => (prev === currentYear ? prev : currentYear));

      const nextNewYearMs = new Date(currentYear + 1, 0, 1, 0, 0, 0, 50).getTime();
      const msRemaining = Math.max(50, nextNewYearMs - now.getTime());
      // Cap individual setTimeout to 24h to stay safely below the 32-bit timer limit
      const delay = Math.min(msRemaining, ONE_DAY_MS);

      timerId = window.setTimeout(syncAndSchedule, delay);
    };

    queueMicrotask(syncAndSchedule);

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        if (timerId !== null) window.clearTimeout(timerId);
        syncAndSchedule();
      }
    };

    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      if (timerId !== null) window.clearTimeout(timerId);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, []);

  return <span suppressHydrationWarning>{year}</span>;
}
