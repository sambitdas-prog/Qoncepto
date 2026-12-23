import type { User } from "@supabase/supabase-js";
import {
  DEVICE_TOKEN_COOKIE,
  RECOVERY_FLOW_COOKIE,
  constantTimeEqual,
  sha256Hex,
} from "@/lib/security/crypto-edge";
import { isDisposableEmail } from "@/lib/validation/auth";

export const DEVICE_COOKIE_NAME = DEVICE_TOKEN_COOKIE;
export const RECOVERY_FLOW_COOKIE_NAME = RECOVERY_FLOW_COOKIE;
export const RECOVERY_GRANT_COOKIE_NAME = "qoncepto_recovery_grant";

/**
 * Matches Supabase Auth session cookies (`sb-<ref>-auth-token` and its `.0`, `.1`
 * chunked parts) while deliberately excluding PKCE verifier cookies
 * (`*-code-verifier`) so middleware and sign-out cleanup never treat an in-flight
 * PKCE verifier as a broken session or wipe it prematurely.
 */
export function isSupabaseSessionCookieName(name: string): boolean {
  return (
    name.startsWith("sb-") &&
    name.includes("-auth-token") &&
    !name.endsWith("-code-verifier")
  );
}

const TRANSIENT_AUTH_ERROR_PATTERN =
  /fetch failed|failed to fetch|load failed|network|timeout|timed out|econnreset|socket|aborterror|temporarily unavailable/i;

/**
 * Classifies whether a Supabase Auth error is transient (network drop, timeout,
 * 5xx/526 edge outage, 429 burst limit, or concurrent refresh-token race) rather
 * than an explicit credential/session rejection.
 *
 * Security invariant: explicit 400/401/403 auth rejections (`invalid_credentials`,
 * `bad_jwt`, `session_not_found`, `user_not_found`, `refresh_token_not_found`)
 * ALWAYS return `false`.
 */
export function isTransientSupabaseAuthError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const err = error as {
    name?: string;
    status?: number;
    code?: string;
    message?: string;
  };

  if (err.name === "AuthRetryableFetchError") return true;

  const code = typeof err.code === "string" ? err.code.toLowerCase() : "";
  if (
    code === "over_request_rate_limit" ||
    code === "refresh_token_already_used"
  ) {
    return true;
  }

  const status = typeof err.status === "number" ? err.status : undefined;
  if (
    status === undefined ||
    status === 0 ||
    status === 408 ||
    status === 429 ||
    status >= 500
  ) {
    return true;
  }

  const message = typeof err.message === "string" ? err.message : "";
  if (
    /already used|rate limit/i.test(message) ||
    TRANSIENT_AUTH_ERROR_PATTERN.test(message)
  ) {
    return true;
  }

  return false;
}

const SHA256_HEX_REGEX = /^[0-9a-f]{64}$/i;

export type VerifiedIdentityResult =
  | { ok: true }
  | {
      ok: false;
      reason:
        | "missing_identity"
        | "anonymous"
        | "unconfirmed_email"
        | "disposable_email";
    };

/**
 * Edge-safe, single source of truth for student identity verification.
 * Rejects anonymous sessions, unconfirmed email/phone accounts, and disposable domains.
 */
export function checkVerifiedStudentIdentity(
  user: Pick<
    User,
    "is_anonymous" | "email" | "email_confirmed_at" | "phone" | "phone_confirmed_at"
  > | null | undefined
): VerifiedIdentityResult {
  if (!user) {
    return { ok: false, reason: "missing_identity" };
  }

  if (user.is_anonymous) {
    return { ok: false, reason: "anonymous" };
  }

  if (user.email && isDisposableEmail(user.email)) {
    return { ok: false, reason: "disposable_email" };
  }

  const hasVerifiedEmail = Boolean(user.email && user.email_confirmed_at);
  const hasVerifiedPhone = Boolean(user.phone && user.phone_confirmed_at);

  if (!hasVerifiedEmail && !hasVerifiedPhone) {
    return { ok: false, reason: "unconfirmed_email" };
  }

  return { ok: true };
}

/**
 * Reads the tamper-proof server-only active device token hash from `app_metadata`.
 * NEVER reads client-writable `user_metadata` for security decisions.
 */
export function getActiveDeviceHashFromUser(
  user: Pick<User, "app_metadata"> | null | undefined
): string | null {
  const raw = user?.app_metadata?.active_device_hash;
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!SHA256_HEX_REGEX.test(trimmed)) return null;
  return trimmed.toLowerCase();
}

export function isRevokedDeviceSession(
  user: Pick<User, "app_metadata"> | null | undefined
): boolean {
  const raw = user?.app_metadata?.active_device_hash;
  return typeof raw === "string" && raw.trim().startsWith("revoked:");
}

export type DeviceSessionVerificationResult =
  | { valid: true; deviceHash: string }
  | {
      valid: false;
      reason:
        | "missing_server_session"
        | "revoked"
        | "missing_cookie"
        | "mismatch";
    };

/**
 * Edge-safe, fail-closed cryptographic verification of the single-device session lock.
 *
 * Security invariants:
 * 1. `app_metadata.active_device_hash` is writable ONLY via `SUPABASE_SERVICE_ROLE_KEY`.
 * 2. Missing `active_device_hash` (e.g. direct GoTrue API login bypassing Qoncepto's
 *    server auth actions) is REJECTED (fail closed).
 * 3. Signed-out sessions carry a `"revoked:<random>"` tombstone and are REJECTED.
 * 4. `qoncepto_device_token` is `HttpOnly; Secure; SameSite=Lax` so client JS/XSS
 *    cannot read or exfiltrate it.
 */
export async function verifyUserDeviceSession(
  user: Pick<User, "app_metadata"> | null | undefined,
  rawCookieToken: string | null | undefined
): Promise<DeviceSessionVerificationResult> {
  if (isRevokedDeviceSession(user)) {
    return { valid: false, reason: "revoked" };
  }

  const serverHash = getActiveDeviceHashFromUser(user);
  if (!serverHash) {
    return { valid: false, reason: "missing_server_session" };
  }

  if (!rawCookieToken || typeof rawCookieToken !== "string") {
    return { valid: false, reason: "missing_cookie" };
  }

  const trimmedCookie = rawCookieToken.trim();
  if (trimmedCookie.length < 16) {
    return { valid: false, reason: "mismatch" };
  }

  const cookieHash = await sha256Hex(trimmedCookie);
  if (!constantTimeEqual(cookieHash.toLowerCase(), serverHash)) {
    return { valid: false, reason: "mismatch" };
  }

  return { valid: true, deviceHash: serverHash };
}
