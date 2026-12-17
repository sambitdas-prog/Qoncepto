import {
  constantTimeEqual,
  hmacSha256Hex,
  sha256Hex,
} from "@/lib/security/crypto-edge";
import {
  getServerCookieSigningSecret,
  type CookieMutator,
} from "@/lib/security/session-lock";

export type RateLimitScope = "signin" | "delete";

export const AUTH_MAX_FAILED_ATTEMPTS = 5;
export const AUTH_LOCKOUT_SECONDS = 5 * 60; // 5 minutes
const ATTEMPT_WINDOW_SECONDS = 5 * 60;
const MAX_STORE_ENTRIES = 5000;
const RATE_LIMIT_DOMAIN = "qoncepto:auth-rl:v1:";

const COOKIE_NAMES: Record<RateLimitScope, string> = {
  signin: "qoncepto_rl_si",
  delete: "qoncepto_rl_del",
};

interface AttemptRecord {
  count: number;
  windowEndsAt: number; // unix seconds
  lockedUntil: number; // unix seconds (0 if not locked)
}

export interface RateLimitCheckResult {
  blocked: boolean;
  retryAfterSeconds: number;
  attemptsUsed: number;
  attemptsRemaining: number;
}

const memoryStore = new Map<string, AttemptRecord>();

function pruneMemoryStore(nowSec: number) {
  if (memoryStore.size < MAX_STORE_ENTRIES) return;
  for (const [k, rec] of memoryStore) {
    if (rec.lockedUntil <= nowSec && rec.windowEndsAt <= nowSec) {
      memoryStore.delete(k);
    }
  }
  if (memoryStore.size >= MAX_STORE_ENTRIES) {
    const oldest = memoryStore.keys().next().value;
    if (oldest) memoryStore.delete(oldest);
  }
}

function normalizeRecord(
  rec: AttemptRecord | null | undefined,
  nowSec: number
): AttemptRecord | null {
  if (!rec) return null;
  if (rec.lockedUntil > nowSec) return rec;
  if (rec.windowEndsAt <= nowSec) return null;
  return { count: rec.count, windowEndsAt: rec.windowEndsAt, lockedUntil: 0 };
}

function mergeRecords(
  a: AttemptRecord | null,
  b: AttemptRecord | null
): AttemptRecord | null {
  if (!a) return b;
  if (!b) return a;
  return {
    count: Math.max(a.count, b.count),
    windowEndsAt: Math.max(a.windowEndsAt, b.windowEndsAt),
    lockedUntil: Math.max(a.lockedUntil, b.lockedUntil),
  };
}

async function signCookieRecord(
  scope: RateLimitScope,
  subjectHash: string,
  rec: AttemptRecord
): Promise<string> {
  const secret = getServerCookieSigningSecret();
  const payload = `${scope}.${subjectHash}.${rec.count}.${rec.windowEndsAt}.${rec.lockedUntil}`;
  const sig = await hmacSha256Hex(secret, `${RATE_LIMIT_DOMAIN}${payload}`);
  return `${payload}.${sig}`;
}

async function parseSignedCookieRecord(
  rawCookie: string | null | undefined,
  expectedScope: RateLimitScope,
  expectedSubjectHash: string,
  nowSec: number
): Promise<AttemptRecord | null> {
  if (!rawCookie || typeof rawCookie !== "string") return null;
  const parts = rawCookie.trim().split(".");
  if (parts.length !== 6) return null;

  const [scope, subjectHash, countStr, windowStr, lockedStr, sig] = parts;
  if (
    scope !== expectedScope ||
    !constantTimeEqual(subjectHash, expectedSubjectHash)
  ) {
    return null;
  }

  const count = Number.parseInt(countStr, 10);
  const windowEndsAt = Number.parseInt(windowStr, 10);
  const lockedUntil = Number.parseInt(lockedStr, 10);
  if (
    !Number.isFinite(count) ||
    !Number.isFinite(windowEndsAt) ||
    !Number.isFinite(lockedUntil)
  ) {
    return null;
  }

  try {
    const secret = getServerCookieSigningSecret();
    const expectedSig = await hmacSha256Hex(
      secret,
      `${RATE_LIMIT_DOMAIN}${scope}.${subjectHash}.${countStr}.${windowStr}.${lockedStr}`
    );
    if (!constantTimeEqual(sig, expectedSig)) return null;
    return normalizeRecord({ count, windowEndsAt, lockedUntil }, nowSec);
  } catch {
    return null;
  }
}

function extractClientIp(requestHeaders?: Headers | null): string | null {
  if (!requestHeaders) return null;
  const cfIp = requestHeaders.get("cf-connecting-ip")?.trim();
  if (cfIp) return cfIp;
  const realIp = requestHeaders.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  const forwarded = requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || null;
}

async function resolveKeys(
  scope: RateLimitScope,
  identifier: string,
  requestHeaders?: Headers | null
): Promise<{
  cookieName: string;
  subjectHash: string;
  memoryKeys: string[];
}> {
  const normalizedId = identifier.trim().toLowerCase();
  const subjectHash = (await sha256Hex(`${scope}:${normalizedId}`)).slice(0, 24);
  const memoryKeys = [`${scope}:id:${subjectHash}`];

  const ip = extractClientIp(requestHeaders);
  if (ip) {
    const ipHash = (await sha256Hex(`${scope}:ip:${ip}:${normalizedId}`)).slice(
      0,
      24
    );
    memoryKeys.push(`${scope}:ip:${ipHash}`);
  }

  return { cookieName: COOKIE_NAMES[scope], subjectHash, memoryKeys };
}

export function formatCooldownDuration(totalSeconds: number): string {
  const safe = Math.max(1, Math.ceil(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  if (mins > 0 && secs > 0) return `${mins}m ${secs}s`;
  if (mins > 0) return `${mins} minute${mins === 1 ? "" : "s"}`;
  return `${secs} second${secs === 1 ? "" : "s"}`;
}

export async function checkAuthRateLimit(params: {
  scope: RateLimitScope;
  identifier: string;
  cookieValue?: string | null;
  requestHeaders?: Headers | null;
}): Promise<RateLimitCheckResult> {
  const nowSec = Math.floor(Date.now() / 1000);
  const { subjectHash, memoryKeys } = await resolveKeys(
    params.scope,
    params.identifier,
    params.requestHeaders
  );

  let combined: AttemptRecord | null = await parseSignedCookieRecord(
    params.cookieValue,
    params.scope,
    subjectHash,
    nowSec
  );

  for (const key of memoryKeys) {
    const mem = normalizeRecord(memoryStore.get(key), nowSec);
    if (!mem) memoryStore.delete(key);
    combined = mergeRecords(combined, mem);
  }

  if (!combined) {
    return {
      blocked: false,
      retryAfterSeconds: 0,
      attemptsUsed: 0,
      attemptsRemaining: AUTH_MAX_FAILED_ATTEMPTS,
    };
  }

  if (combined.lockedUntil > nowSec) {
    return {
      blocked: true,
      retryAfterSeconds: combined.lockedUntil - nowSec,
      attemptsUsed: AUTH_MAX_FAILED_ATTEMPTS,
      attemptsRemaining: 0,
    };
  }

  return {
    blocked: false,
    retryAfterSeconds: 0,
    attemptsUsed: combined.count,
    attemptsRemaining: Math.max(0, AUTH_MAX_FAILED_ATTEMPTS - combined.count),
  };
}

export async function recordFailedAuthAttempt(params: {
  scope: RateLimitScope;
  identifier: string;
  cookieValue?: string | null;
  cookiesApi: CookieMutator;
  requestHeaders?: Headers | null;
}): Promise<RateLimitCheckResult> {
  const nowSec = Math.floor(Date.now() / 1000);
  pruneMemoryStore(nowSec);

  const { cookieName, subjectHash, memoryKeys } = await resolveKeys(
    params.scope,
    params.identifier,
    params.requestHeaders
  );

  let existing: AttemptRecord | null = await parseSignedCookieRecord(
    params.cookieValue,
    params.scope,
    subjectHash,
    nowSec
  );

  for (const key of memoryKeys) {
    const mem = normalizeRecord(memoryStore.get(key), nowSec);
    existing = mergeRecords(existing, mem);
  }

  const nextCount = (existing?.count ?? 0) + 1;
  const isNowLocked = nextCount >= AUTH_MAX_FAILED_ATTEMPTS;
  const nextRecord: AttemptRecord = {
    count: isNowLocked ? AUTH_MAX_FAILED_ATTEMPTS : nextCount,
    windowEndsAt: isNowLocked
      ? nowSec + AUTH_LOCKOUT_SECONDS
      : Math.max(existing?.windowEndsAt ?? 0, nowSec + ATTEMPT_WINDOW_SECONDS),
    lockedUntil: isNowLocked ? nowSec + AUTH_LOCKOUT_SECONDS : 0,
  };

  for (const key of memoryKeys) {
    memoryStore.set(key, nextRecord);
  }

  try {
    const signed = await signCookieRecord(params.scope, subjectHash, nextRecord);
    const maxAge = isNowLocked
      ? AUTH_LOCKOUT_SECONDS
      : Math.max(60, nextRecord.windowEndsAt - nowSec);
    params.cookiesApi.set(cookieName, signed, {
      path: "/",
      maxAge,
      sameSite: "lax",
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
    });
  } catch {
    // Server memory store still enforces throttling if cookie write fails
  }

  return {
    blocked: isNowLocked,
    retryAfterSeconds: isNowLocked ? AUTH_LOCKOUT_SECONDS : 0,
    attemptsUsed: nextRecord.count,
    attemptsRemaining: Math.max(0, AUTH_MAX_FAILED_ATTEMPTS - nextRecord.count),
  };
}

export async function clearAuthRateLimit(params: {
  scope: RateLimitScope;
  identifier: string;
  cookiesApi: CookieMutator;
  requestHeaders?: Headers | null;
}): Promise<void> {
  const { cookieName, memoryKeys } = await resolveKeys(
    params.scope,
    params.identifier,
    params.requestHeaders
  );

  for (const key of memoryKeys) {
    memoryStore.delete(key);
  }

  try {
    params.cookiesApi.set(cookieName, "", {
      path: "/",
      maxAge: 0,
      sameSite: "lax",
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
    });
  } catch {
    // Ignore cookie clear failures
  }
}

export function getRateLimitCookieName(scope: RateLimitScope): string {
  return COOKIE_NAMES[scope];
}
