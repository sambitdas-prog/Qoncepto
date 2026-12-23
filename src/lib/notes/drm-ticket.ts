import crypto from "node:crypto";

export type DrmMediaIntent =
  | "view"
  | "unit_view"
  | "short_notes_view"
  | "ppt_view"
  | "pyq_view"
  | "video";

export interface DrmTicketPayload {
  userId: string;
  deviceToken: string;
  topicId: string;
  intent: DrmMediaIntent;
  exp: number;
  nonce: string;
}

const CONSUMED_NONCES = new Map<string, number>();
const MAX_NONCE_CACHE = 10000;
const MIN_SECRET_LENGTH = 32;

const globalForDrm = globalThis as unknown as {
  __QONCEPTO_DEV_DRM_SECRET__?: string;
};

/**
 * Resolves the dedicated server-side DRM HMAC-SHA256 signing secret.
 *
 * Security invariants:
 * - NEVER falls back to `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`,
 *   or any hardcoded string literal.
 * - In production (`NODE_ENV === "production"`), requires `DRM_SIGNING_SECRET` (>= 32 chars)
 *   and fails closed by throwing if absent or weak.
 * - In local dev/test, generates a process-random ephemeral 32-byte hex secret once.
 */
export function getDrmSigningSecret(): string {
  const configured = process.env.DRM_SIGNING_SECRET?.trim();
  if (configured && configured.length >= MIN_SECRET_LENGTH) {
    return configured;
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "DRM_SIGNING_SECRET is missing or shorter than 32 characters. Refusing to sign or verify DRM tickets."
    );
  }

  if (!globalForDrm.__QONCEPTO_DEV_DRM_SECRET__) {
    globalForDrm.__QONCEPTO_DEV_DRM_SECRET__ = crypto
      .randomBytes(32)
      .toString("hex");
  }
  return globalForDrm.__QONCEPTO_DEV_DRM_SECRET__;
}

function pruneExpiredNonces(nowMs: number) {
  if (CONSUMED_NONCES.size < MAX_NONCE_CACHE) return;
  for (const [nonce, expiresAtMs] of CONSUMED_NONCES.entries()) {
    if (expiresAtMs <= nowMs) {
      CONSUMED_NONCES.delete(nonce);
    }
  }
}

/**
 * Generates a short-lived, device-bound HMAC-SHA256 ticket for viewing
 * a topic's PDF inside the secured reader or streaming a topic's video.
 * Sharing this URL with any other user, browser, or device will fail verification.
 */
export function createDrmStreamTicket(params: {
  userId: string;
  deviceToken: string;
  topicId: string;
  intent: DrmMediaIntent;
  ttlSeconds?: number;
}): string {
  if (!params.deviceToken || params.deviceToken.trim().length < 16) {
    throw new Error("A verified device session binding hash is required.");
  }

  const secret = getDrmSigningSecret();
  const ttl = params.ttlSeconds ?? 60;
  const payload: DrmTicketPayload = {
    userId: params.userId,
    deviceToken: params.deviceToken.trim(),
    topicId: params.topicId,
    intent: params.intent,
    exp: Math.floor(Date.now() / 1000) + ttl,
    nonce: crypto.randomBytes(12).toString("hex"),
  };

  const payloadBase64 = Buffer.from(JSON.stringify(payload), "utf-8").toString(
    "base64url"
  );
  const signature = crypto
    .createHmac("sha256", secret)
    .update(payloadBase64)
    .digest("base64url");

  return `${payloadBase64}.${signature}`;
}

/**
 * Verifies a DRM ticket's cryptographic signature, expiration, userId, deviceToken, topicId,
 * and intent, and burns its one-time nonce when `consumeNonce` is true.
 */
export function verifyAndConsumeDrmTicket(params: {
  ticket: string | null | undefined;
  expectedUserId: string;
  expectedDeviceToken: string;
  expectedTopicId: string;
  expectedIntent: DrmMediaIntent;
  consumeNonce?: boolean;
}): { valid: boolean; reason?: string } {
  const {
    ticket,
    expectedUserId,
    expectedDeviceToken,
    expectedTopicId,
    expectedIntent,
    consumeNonce = true,
  } = params;

  if (!ticket || typeof ticket !== "string") {
    return {
      valid: false,
      reason: "Missing security ticket. Direct link access is blocked.",
    };
  }

  if (!expectedDeviceToken || expectedDeviceToken.trim().length < 16) {
    return {
      valid: false,
      reason: "Missing verified device binding for this session.",
    };
  }

  const parts = ticket.split(".");
  if (parts.length !== 2) {
    return { valid: false, reason: "Malformed security ticket." };
  }

  const [payloadBase64, providedSig] = parts;
  if (!payloadBase64 || !providedSig) {
    return { valid: false, reason: "Invalid security ticket." };
  }

  let secret: string;
  try {
    secret = getDrmSigningSecret();
  } catch {
    return {
      valid: false,
      reason: "DRM signing configuration is unavailable.",
    };
  }

  const expectedSig = crypto
    .createHmac("sha256", secret)
    .update(payloadBase64)
    .digest("base64url");

  const sigBufferA = Buffer.from(providedSig);
  const sigBufferB = Buffer.from(expectedSig);
  if (
    sigBufferA.length !== sigBufferB.length ||
    !crypto.timingSafeEqual(sigBufferA, sigBufferB)
  ) {
    return {
      valid: false,
      reason: "Invalid cryptographic signature. Link tampering detected.",
    };
  }

  let payload: DrmTicketPayload;
  try {
    payload = JSON.parse(
      Buffer.from(payloadBase64, "base64url").toString("utf-8")
    ) as DrmTicketPayload;
  } catch {
    return { valid: false, reason: "Corrupted ticket payload." };
  }

  const nowSeconds = Math.floor(Date.now() / 1000);
  if (!payload.exp || payload.exp < nowSeconds) {
    return {
      valid: false,
      reason: "This secure stream ticket has expired. Please reload the topic.",
    };
  }

  if (payload.userId !== expectedUserId) {
    return {
      valid: false,
      reason:
        "Access blocked: This URL belongs to another student account and cannot be shared.",
    };
  }

  if (payload.deviceToken !== expectedDeviceToken.trim()) {
    return {
      valid: false,
      reason:
        "Access blocked: This URL is bound to another device session and cannot be shared.",
    };
  }

  if (payload.topicId !== expectedTopicId) {
    return {
      valid: false,
      reason: "Access blocked: Topic mismatch.",
    };
  }

  if (payload.intent !== expectedIntent) {
    return {
      valid: false,
      reason: "Access blocked: Unauthorized media intent.",
    };
  }

  const nowMs = Date.now();
  pruneExpiredNonces(nowMs);

  const existingExpiry = CONSUMED_NONCES.get(payload.nonce);
  if (existingExpiry && existingExpiry > nowMs) {
    return {
      valid: false,
      reason:
        "Access blocked: One-time secure link has already been used. Copy-pasting or sharing URLs is strictly prohibited.",
    };
  }

  if (consumeNonce) {
    CONSUMED_NONCES.set(payload.nonce, payload.exp * 1000 + 60_000);
  }

  return { valid: true };
}

/**
 * Derives a unique, one-time 256-bit AES key (64 hex chars) bound to a specific
 * DRM ticket without ever exposing `DRM_SIGNING_SECRET`.
 */
export function deriveTicketAesKeyHex(ticket: string): string {
  const secret = getDrmSigningSecret();
  return crypto
    .createHmac("sha256", secret)
    .update(`unit-pdf-aes:${ticket}`, "utf8")
    .digest("hex");
}

/**
 * Encrypts raw PDF bytes using AES-256-GCM for wire transport.
 * Wire layout: `[12-byte random IV][ciphertext][16-byte GCM auth tag]`,
 * directly compatible with browser Web Crypto `crypto.subtle.decrypt("AES-GCM")`.
 */
export function encryptPdfPayload(
  rawBytes: Uint8Array,
  keyHex: string
): Buffer {
  const key = Buffer.from(keyHex, "hex");
  if (key.byteLength !== 32) {
    throw new Error("AES-256-GCM key must be exactly 32 bytes (64 hex chars).");
  }

  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(rawBytes), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return Buffer.concat([iv, encrypted, authTag]);
}
