import { cache } from "react";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import type { User } from "@supabase/supabase-js";
import {
  DEVICE_COOKIE_NAME,
  checkVerifiedStudentIdentity,
  isSupabaseSessionCookieName,
  isTransientSupabaseAuthError,
  verifyUserDeviceSession,
} from "@/lib/security/device-session";
import type { QonceptoJwtPayload } from "@/lib/supabase/jwt";

function getSupabaseEnv() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const supabaseKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

  // NEVER fall back to SUPABASE_SERVICE_ROLE_KEY in user-scoped SSR clients.
  if (!supabaseUrl || !supabaseKey) {
    throw new Error(
      "Missing Supabase environment variables. Please ensure NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (or NEXT_PUBLIC_SUPABASE_ANON_KEY) are configured."
    );
  }

  return { supabaseUrl, supabaseKey };
}

/**
 * Cookie-aware, RLS-enforced Supabase SSR client for Server Components,
 * Server Actions, and Route Handlers.
 */
export async function createServerSupabaseClient() {
  const { supabaseUrl, supabaseKey } = getSupabaseEnv();
  const cookieStore = await cookies();

  return createServerClient(supabaseUrl, supabaseKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options)
          );
        } catch {
          // Called from a Server Component where mutating cookies is ignored
          // (session refresh is handled by src/middleware.ts).
        }
      },
    },
  });
}

export type AuthenticatedStudent = {
  id: string;
  email: string;
  phone: string | null;
  verifiedPhone: string | null;
  fullName: string;
  firstName: string;
  avatarUrl: string | null;
  emailConfirmedAt: string | null;
  authProviders: string[];
  hasPasswordAuth: boolean;
  activeDeviceInfo: string | null;
  activeLoginAt: string | null;
  deviceBindingHash: string;
  jwt: QonceptoJwtPayload | null;
  accessToken: string | null;
  rawUser: User;
};

export function hasVerifiedIdentity(user: User): boolean {
  if (user.is_anonymous) {
    return false;
  }

  const hasVerifiedEmail = Boolean(user.email && user.email_confirmed_at);
  const hasVerifiedPhone = Boolean(user.phone && user.phone_confirmed_at);
  return hasVerifiedEmail || hasVerifiedPhone;
}

/**
 * Cryptographically verifies the current user session against Supabase Auth via `getUser()`,
 * enforces verified identity + non-disposable email, and enforces the fail-closed
 * server-authoritative single-device session lock (`app_metadata.active_device_hash`).
 *
 * Wrapped in React.cache() so layouts and pages share a single network round-trip per request.
 */
export const getAuthenticatedUser = cache(
  async (): Promise<AuthenticatedStudent | null> => {
    try {
      const cookieStore = await cookies();
      const hasAuthCookie = cookieStore
        .getAll()
        .some((c) => isSupabaseSessionCookieName(c.name));

      if (!hasAuthCookie) {
        return null;
      }

      const supabase = await createServerSupabaseClient();
      let {
        data: { user },
        error,
      } = await supabase.auth.getUser();

      if ((!user || error) && isTransientSupabaseAuthError(error)) {
        await new Promise((resolve) => setTimeout(resolve, 200));
        const retryRes = await supabase.auth.getUser();
        user = retryRes.data.user;
        error = retryRes.error;
      }

      if (error || !user) {
        return null;
      }

      const identity = checkVerifiedStudentIdentity(user);
      if (!identity.ok) {
        return null;
      }

      const rawDeviceCookie =
        cookieStore.get(DEVICE_COOKIE_NAME)?.value || null;
      const deviceLock = await verifyUserDeviceSession(user, rawDeviceCookie);
      if (!deviceLock.valid) {
        return null;
      }

      const meta = user.user_metadata ?? {};
      const appMeta = user.app_metadata ?? {};

      const verifiedPhone = user.phone || null;
      const contactPhone =
        typeof meta.phone_number === "string" && meta.phone_number.trim()
          ? meta.phone_number.trim()
          : null;
      const phone = verifiedPhone || contactPhone;

      const fullName =
        (
          meta.full_name ||
          meta.name ||
          [meta.first_name, meta.last_name].filter(Boolean).join(" ") ||
          user.email?.split("@")[0] ||
          phone ||
          "Student"
        )
          .toString()
          .trim() || "Student";

      const firstName = fullName.split(/\s+/)[0] || "Student";
      const avatarUrl =
        meta.avatar_url === ""
          ? null
          : typeof meta.avatar_url === "string" && meta.avatar_url.trim().length > 0
          ? meta.avatar_url
          : typeof meta.picture === "string" && meta.picture.trim().length > 0
          ? meta.picture
          : null;

      const providerSet = new Set<string>();
      if (typeof appMeta.provider === "string" && appMeta.provider) {
        providerSet.add(appMeta.provider);
      }
      if (Array.isArray(appMeta.providers)) {
        for (const p of appMeta.providers) {
          if (typeof p === "string" && p) providerSet.add(p);
        }
      }
      if (Array.isArray(user.identities)) {
        for (const identity of user.identities) {
          if (typeof identity?.provider === "string" && identity.provider) {
            providerSet.add(identity.provider);
          }
        }
      }
      const authProviders = Array.from(providerSet);
      const hasPasswordAuth =
        authProviders.length === 0 || authProviders.includes("email");

      const activeDeviceInfo =
        (typeof appMeta.active_device_info === "string" &&
          appMeta.active_device_info) ||
        (typeof meta.active_device_info === "string" && meta.active_device_info) ||
        null;

      const activeLoginAt =
        (typeof appMeta.active_login_at === "string" &&
          appMeta.active_login_at) ||
        (typeof meta.active_login_at === "string" && meta.active_login_at) ||
        null;

      return {
        id: user.id,
        email: user.email ?? "",
        phone,
        verifiedPhone,
        fullName,
        firstName,
        avatarUrl,
        emailConfirmedAt: user.email_confirmed_at ?? null,
        authProviders,
        hasPasswordAuth,
        activeDeviceInfo,
        activeLoginAt,
        deviceBindingHash: deviceLock.deviceHash,
        jwt: null,
        accessToken: null,
        rawUser: user,
      };
    } catch {
      return null;
    }
  }
);
