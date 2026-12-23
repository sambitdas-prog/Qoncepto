"use client";

import { useEffect, useRef } from "react";
import { getSessionHealthAction } from "@/app/(auth)/actions";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";

/**
 * Server-backed single-device session monitor.
 * Checks session validity on tab focus / visibilitychange (no 15s polling storm)
 * without touching the HttpOnly `qoncepto_device_token` cookie from client JS.
 */
const MIN_CHECK_INTERVAL_MS = 5000;

export function SingleSessionGuard() {
  const checkingRef = useRef(false);
  const lastCheckAtRef = useRef(0);

  useEffect(() => {
    let mounted = true;

    const verifySingleDeviceLock = async () => {
      const now = Date.now();
      if (
        checkingRef.current ||
        now - lastCheckAtRef.current < MIN_CHECK_INTERVAL_MS
      ) {
        return;
      }
      checkingRef.current = true;
      lastCheckAtRef.current = now;

      try {
        const result = await getSessionHealthAction();
        if (!mounted) return;

        if (result.status === "replaced" || result.status === "invalid") {
          try {
            const supabase = createBrowserSupabaseClient();
            await supabase.auth.signOut({ scope: "local" });
          } catch {
            // Ignore local sign-out failure
          }

          const destination =
            result.status === "replaced"
              ? "/sign-in?reason=session_replaced"
              : "/sign-in";
          window.location.assign(destination);
        }
        // Ignore "ok" and "transient_error" so network blips do not evict honest students
      } catch {
        // Ignore transient network errors
      } finally {
        checkingRef.current = false;
      }
    };

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === "visible") {
        void verifySingleDeviceLock();
      }
    };

    window.addEventListener("focus", handleVisibilityOrFocus);
    document.addEventListener("visibilitychange", handleVisibilityOrFocus);

    return () => {
      mounted = false;
      window.removeEventListener("focus", handleVisibilityOrFocus);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
    };
  }, []);

  return null;
}
