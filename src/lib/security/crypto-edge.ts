/**
 * Edge-safe cryptographic and validation primitives using Web Crypto (`crypto.subtle`).
 * Safe to import from Edge Middleware (`src/middleware.ts`), Cloudflare Workers,
 * Server Components, Server Actions, Route Handlers, and Vitest without `node:crypto`.
 */

export const DEVICE_TOKEN_COOKIE = "qoncepto_device_token";
export const RECOVERY_FLOW_COOKIE = "qoncepto_recovery_flow";
export const FEEDBACK_COOLDOWN_COOKIE = "qoncepto_fb_cd";

/**
 * Matches any valid PostgreSQL 8-4-4-4-12 hexadecimal UUID (including non-RFC4122 seed UUIDs)
 * while strictly blocking PostgREST filter-injection characters (commas, dots, parens, spaces).
 */
export const UUID_LIKE_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuidLike(value: string | null | undefined): boolean {
  if (!value || typeof value !== "string") return false;
  return UUID_LIKE_REGEX.test(value.trim());
}

function bytesToHex(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, "0");
  }
  return out;
}

export async function sha256Hex(input: string): Promise<string> {
  const encoded = new TextEncoder().encode(input);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", encoded);
  return bytesToHex(new Uint8Array(digest));
}

export async function hmacSha256Hex(
  secret: string,
  message: string
): Promise<string> {
  const encoder = new TextEncoder();
  const key = await globalThis.crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await globalThis.crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(message)
  );
  return bytesToHex(new Uint8Array(sig));
}

/**
 * Constant-time string comparison resistant to timing side-channels.
 */
export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function generateRandomHex(byteLength = 32): string {
  const bytes = new Uint8Array(byteLength);
  globalThis.crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function getTrustedOriginFromUrl(
  rawUrl: string | null | undefined
): string | null {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}
