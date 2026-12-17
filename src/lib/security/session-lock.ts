import type { User } from "@supabase/supabase-js";
import {
  FEEDBACK_COOLDOWN_COOKIE,
  constantTimeEqual,
  generateRandomHex,
  hmacSha256Hex,
  sha256Hex,
} from "@/lib/security/crypto-edge";
import {
  DEVICE_COOKIE_NAME,
  RECOVERY_GRANT_COOKIE_NAME,
  getActiveDeviceHashFromUser,
  verifyUserDeviceSession,
} from "@/lib/security/device-session";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

const DEVICE_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 days
const RECOVERY_GRANT_TTL_SECONDS = 60 * 10; // 10 minutes
const RECOVERY_GRANT_DOMAIN = "qoncepto:recovery-grant:v1:";
const COOLDOWN_DOMAIN = "qoncepto:feedback-cooldown:v1:";

export interface CookieMutator {
  set(
    name: string,
    value: string,
    options?: {
      path?: string;
      maxAge?: number;
      sameSite?: "lax" | "strict" | "none";
      httpOnly?: boolean;
      secure?: boolean;
    }
  ): unknown;
  delete(name: string): unknown;
}

const globalForServerSigning = globalThis as unknown as {
  __QONCEPTO_DEV_SESSION_SIGNING_KEY__?: string;
};

/**
 * Resolves the server-side HMAC secret for internal HttpOnly security cookies
 * (recovery grants, feedback cooldowns). Never falls back to a public key or
 * hardcoded constant.
 */
export function getServerCookieSigningSecret(): string {
  const configured =
    process.env.DRM_SIGNING_SECRET?.trim() ||
    process.env.MEDIA_SIGNING_SECRET?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (configured && configured.length >= 32) {
    return configured;
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "Server cookie signing secret is missing. Configure DRM_SIGNING_SECRET or SUPABASE_SERVICE_ROLE_KEY."
    );
  }

  if (!globalForServerSigning.__QONCEPTO_DEV_SESSION_SIGNING_KEY__) {
    globalForServerSigning.__QONCEPTO_DEV_SESSION_SIGNING_KEY__ =
      generateRandomHex(32);
  }
  return globalForServerSigning.__QONCEPTO_DEV_SESSION_SIGNING_KEY__;
}

export function buildDeviceCookieOptions() {
  return {
    path: "/",
    maxAge: DEVICE_COOKIE_MAX_AGE_SECONDS,
    sameSite: "lax" as const,
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
  };
}

export function applyDeviceSessionCookie(
  cookiesApi: CookieMutator,
  rawDeviceToken: string
): void {
  cookiesApi.set(
    DEVICE_COOKIE_NAME,
    rawDeviceToken,
    buildDeviceCookieOptions()
  );
}

export function clearDeviceSessionCookie(cookiesApi: CookieMutator): void {
  cookiesApi.set(DEVICE_COOKIE_NAME, "", {
    ...buildDeviceCookieOptions(),
    maxAge: 0,
  });
}

export function applyRecoveryGrantCookie(
  cookiesApi: CookieMutator,
  grantToken: string
): void {
  cookiesApi.set(RECOVERY_GRANT_COOKIE_NAME, grantToken, {
    path: "/",
    maxAge: RECOVERY_GRANT_TTL_SECONDS,
    sameSite: "lax",
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
  });
}

export function clearRecoveryGrantCookie(cookiesApi: CookieMutator): void {
  cookiesApi.set(RECOVERY_GRANT_COOKIE_NAME, "", {
    path: "/",
    maxAge: 0,
    sameSite: "lax",
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
  });
}

/**
 * Mints a short-lived HMAC-SHA256 recovery grant token bound to `userId`.
 * Stored in an `HttpOnly; Secure; SameSite=Lax` cookie so client JS/XSS cannot forge it.
 */
export async function createRecoveryGrantToken(
  userId: string
): Promise<string> {
  const secret = getServerCookieSigningSecret();
  const exp = Math.floor(Date.now() / 1000) + RECOVERY_GRANT_TTL_SECONDS;
  const nonce = generateRandomHex(12);
  const payload = `${userId}.${exp}.${nonce}`;
  const sig = await hmacSha256Hex(secret, `${RECOVERY_GRANT_DOMAIN}${payload}`);
  return `${payload}.${sig}`;
}

export async function verifyRecoveryGrantToken(
  token: string | null | undefined,
  expectedUserId: string
): Promise<boolean> {
  if (!token || typeof token !== "string") return false;
  const parts = token.trim().split(".");
  if (parts.length !== 4) return false;

  const [userId, expStr, nonce, sig] = parts;
  if (!userId || !expStr || !nonce || !sig) return false;
  if (!constantTimeEqual(userId, expectedUserId)) return false;

  const exp = Number.parseInt(expStr, 10);
  if (!Number.isFinite(exp) || Math.floor(Date.now() / 1000) > exp) {
    return false;
  }

  try {
    const secret = getServerCookieSigningSecret();
    const expectedSig = await hmacSha256Hex(
      secret,
      `${RECOVERY_GRANT_DOMAIN}${userId}.${expStr}.${nonce}`
    );
    return constantTimeEqual(sig, expectedSig);
  } catch {
    return false;
  }
}

export async function createSignedCooldownToken(
  userId: string,
  ttlSeconds = 60
): Promise<string> {
  const secret = getServerCookieSigningSecret();
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const payload = `${userId}.${exp}`;
  const sig = await hmacSha256Hex(secret, `${COOLDOWN_DOMAIN}${payload}`);
  return `${payload}.${sig}`;
}

export async function verifySignedCooldownActive(
  token: string | null | undefined,
  expectedUserId: string
): Promise<{ active: boolean; remainingSeconds: number }> {
  if (!token || typeof token !== "string") {
    return { active: false, remainingSeconds: 0 };
  }
  const parts = token.trim().split(".");
  if (parts.length !== 3) {
    return { active: false, remainingSeconds: 0 };
  }
  const [userId, expStr, sig] = parts;
  if (!userId || !expStr || !sig || !constantTimeEqual(userId, expectedUserId)) {
    return { active: false, remainingSeconds: 0 };
  }

  const exp = Number.parseInt(expStr, 10);
  const now = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(exp) || now >= exp) {
    return { active: false, remainingSeconds: 0 };
  }

  try {
    const secret = getServerCookieSigningSecret();
    const expectedSig = await hmacSha256Hex(
      secret,
      `${COOLDOWN_DOMAIN}${userId}.${expStr}`
    );
    if (!constantTimeEqual(sig, expectedSig)) {
      return { active: false, remainingSeconds: 0 };
    }
    return { active: true, remainingSeconds: exp - now };
  } catch {
    return { active: false, remainingSeconds: 0 };
  }
}

export function applyFeedbackCooldownCookie(
  cookiesApi: CookieMutator,
  token: string,
  ttlSeconds = 60
): void {
  cookiesApi.set(FEEDBACK_COOLDOWN_COOKIE, token, {
    path: "/",
    maxAge: ttlSeconds,
    sameSite: "lax",
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
  });
}

// Re-export device lock verification helpers for convenience
export { getActiveDeviceHashFromUser, verifyUserDeviceSession };

export interface StampDeviceSessionResult {
  ok: boolean;
  deviceToken?: string;
  deviceHash?: string;
  replacedPreviousDevice: boolean;
  previousDeviceInfo: string;
  loginTimestamp: string;
  error?: string;
}

/**
 * Rotates and stamps a fresh cryptographic single-device session into server-only
 * `auth.users.app_metadata` via `SUPABASE_SERVICE_ROLE_KEY`.
 *
 * Fails closed (`ok: false`) if `SUPABASE_SERVICE_ROLE_KEY` is missing — never
 * downgrades to client-writable `user_metadata`.
 */
export async function stampServerDeviceSession(params: {
  user: Pick<User, "id" | "app_metadata" | "user_metadata">;
  deviceInfo?: string | null;
  existingCookieToken?: string | null;
}): Promise<StampDeviceSessionResult> {
  const loginTimestamp = new Date().toISOString();
  const admin = createAdminSupabaseClient();
  if (!admin) {
    return {
      ok: false,
      replacedPreviousDevice: false,
      previousDeviceInfo: "Previous Browser / Device",
      loginTimestamp,
      error:
        "Server session lock is not configured (missing SUPABASE_SERVICE_ROLE_KEY).",
    };
  }

  const { data: userRes, error: lookupErr } =
    await admin.auth.admin.getUserById(params.user.id);
  if (lookupErr || !userRes?.user) {
    return {
      ok: false,
      replacedPreviousDevice: false,
      previousDeviceInfo: "Previous Browser / Device",
      loginTimestamp,
      error:
        lookupErr?.message ||
        "Unable to verify student account for session lock.",
    };
  }

  const existingUser = userRes.user;
  const existingAppMeta = (existingUser.app_metadata ?? {}) as Record<
    string,
    unknown
  >;
  const existingUserMeta = (existingUser.user_metadata ?? {}) as Record<
    string,
    unknown
  >;

  const previousHash = getActiveDeviceHashFromUser(existingUser);
  const previousDeviceInfo =
    (typeof existingAppMeta.active_device_info === "string" &&
      existingAppMeta.active_device_info) ||
    (typeof existingUserMeta.active_device_info === "string" &&
      existingUserMeta.active_device_info) ||
    "Previous Browser / Device";

  let existingCookieHash: string | null = null;
  if (params.existingCookieToken && params.existingCookieToken.trim().length > 0) {
    existingCookieHash = await sha256Hex(params.existingCookieToken.trim());
  }

  const replacedPreviousDevice = Boolean(
    previousHash &&
      (!existingCookieHash || !constantTimeEqual(previousHash, existingCookieHash))
  );

  const deviceToken = generateRandomHex(32);
  const deviceHash = await sha256Hex(deviceToken);
  const safeDeviceInfo = (params.deviceInfo || "Web Browser")
    .replace(/[\r\n]+/g, " ")
    .slice(0, 200);

  const { error: updateErr } = await admin.auth.admin.updateUserById(
    params.user.id,
    {
      app_metadata: {
        ...existingAppMeta,
        active_device_hash: deviceHash,
        active_device_info: safeDeviceInfo,
        active_login_at: loginTimestamp,
      },
      user_metadata: {
        ...existingUserMeta,
        // Scrub legacy client-writable token so nothing depends on it
        active_device_token: null,
        year: new Date().getFullYear(),
      },
    }
  );

  if (updateErr) {
    return {
      ok: false,
      replacedPreviousDevice: false,
      previousDeviceInfo,
      loginTimestamp,
      error: `Failed to stamp single-device session: ${updateErr.message}`,
    };
  }

  return {
    ok: true,
    deviceToken,
    deviceHash,
    replacedPreviousDevice,
    previousDeviceInfo,
    loginTimestamp,
  };
}

/**
 * Permanently invalidates the current active device token on sign-out by writing
 * a `"revoked:<random>"` tombstone into `app_metadata.active_device_hash` (never `null`).
 * Any stolen JWT + cookie from that session is immediately rejected on the next request.
 */
export async function invalidateServerDeviceSession(
  user: Pick<User, "id">
): Promise<void> {
  const admin = createAdminSupabaseClient();
  if (!admin) return;

  try {
    const { data: userRes } = await admin.auth.admin.getUserById(user.id);
    const existingAppMeta = (userRes?.user?.app_metadata ?? {}) as Record<
      string,
      unknown
    >;
    const existingUserMeta = (userRes?.user?.user_metadata ?? {}) as Record<
      string,
      unknown
    >;
    const revokedTombstone = `revoked:${generateRandomHex(16)}`;

    await admin.auth.admin.updateUserById(user.id, {
      app_metadata: {
        ...existingAppMeta,
        active_device_hash: revokedTombstone,
      },
      user_metadata: {
        ...existingUserMeta,
        active_device_token: null,
      },
    });
  } catch {
    // Best-effort cleanup during sign-out
  }
}
