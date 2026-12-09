import { createClient, type SupabaseClient } from "@supabase/supabase-js";

function assertServerOnly() {
  if (typeof window !== "undefined") {
    throw new Error(
      "createAdminSupabaseClient() must never be called in a browser environment."
    );
  }
}

/**
 * Creates a server-only Supabase Admin client using `SUPABASE_SERVICE_ROLE_KEY`.
 * Bypasses PostgreSQL RLS — ONLY invoke after verifying authentication & authorization
 * in a trusted Server Action, Route Handler, or Server Component DAL.
 *
 * Returns `null` if `SUPABASE_SERVICE_ROLE_KEY` is not configured.
 */
export function createAdminSupabaseClient(): SupabaseClient | null {
  assertServerOnly();

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!supabaseUrl || !serviceRoleKey) {
    return null;
  }

  return createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

/**
 * Strict variant that fails closed if `SUPABASE_SERVICE_ROLE_KEY` is absent.
 */
export function requireAdminSupabaseClient(): SupabaseClient {
  const client = createAdminSupabaseClient();
  if (!client) {
    throw new Error(
      "Missing SUPABASE_SERVICE_ROLE_KEY or NEXT_PUBLIC_SUPABASE_URL on the server."
    );
  }
  return client;
}
