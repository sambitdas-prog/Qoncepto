"use client";

import { signOutStudentAction } from "@/app/(auth)/actions";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";

const EPHEMERAL_STORAGE_KEYS = [
  "qoncepto_recovery_grant",
  "qoncepto_consumed_recovery_tokens",
  "qoncepto_realtime_feed",
];

const EPHEMERAL_STORAGE_PREFIXES = ["qoncepto_resume_"];

/**
 * Performs a clean zero-trust student sign-out:
 * 1. Writes a `"revoked:<random>"` tombstone into server-only `app_metadata.active_device_hash`
 *    and wipes HttpOnly auth/device cookies via `signOutStudentAction()`.
 * 2. Signs out the browser Supabase client locally.
 * 3. Clears ephemeral session/feed/resume storage without wiping student-local study progress
 *    (`qoncepto_completed_*` / `qoncepto_student_tasks`).
 * 4. Performs a hard browser navigation to `/sign-in` so all React state is discarded.
 */
export async function performStudentSignOut(): Promise<void> {
  try {
    await signOutStudentAction();
  } catch {
    // Continue local cleanup even if network failed
  }

  try {
    const supabase = createBrowserSupabaseClient();
    await supabase.auth.signOut({ scope: "local" });
  } catch {
    // Ignore local sign-out failures
  }

  if (typeof window !== "undefined") {
    for (const storage of [window.localStorage, window.sessionStorage]) {
      try {
        for (const key of EPHEMERAL_STORAGE_KEYS) {
          storage.removeItem(key);
        }
        const toRemove: string[] = [];
        for (let i = 0; i < storage.length; i++) {
          const key = storage.key(i);
          if (
            key &&
            EPHEMERAL_STORAGE_PREFIXES.some((prefix) => key.startsWith(prefix))
          ) {
            toRemove.push(key);
          }
        }
        for (const key of toRemove) {
          storage.removeItem(key);
        }
      } catch {
        // Ignore storage restrictions
      }
    }

    window.location.assign("/sign-in");
  }
}
