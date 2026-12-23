import { afterEach, describe, expect, it, vi } from "vitest";
import {
  constantTimeEqual,
  escapeHtml,
  hmacSha256Hex,
  isValidUuidLike,
  sha256Hex,
} from "@/lib/security/crypto-edge";
import {
  checkVerifiedStudentIdentity,
  isSupabaseSessionCookieName,
  isTransientSupabaseAuthError,
  verifyUserDeviceSession,
} from "@/lib/security/device-session";
import {
  createDrmStreamTicket,
  deriveTicketAesKeyHex,
  encryptPdfPayload,
  getDrmSigningSecret,
  verifyAndConsumeDrmTicket,
} from "@/lib/notes/drm-ticket";
import {
  isSafeHlsSegmentName,
  rewriteHlsManifestSegments,
  signMediaGatekeeperUrl,
} from "@/lib/notes/hls-manifest";
import {
  createRecoveryGrantToken,
  createSignedCooldownToken,
  verifyRecoveryGrantToken,
  verifySignedCooldownActive,
} from "@/lib/security/session-lock";
import mediaGatekeeperWorker from "../../workers/media-gatekeeper/src/index";
import { GET as unitPdfRouteGet } from "@/app/api/notes/unit-pdf/[unitId]/route";
import { POST as cashfreeWebhookPost } from "@/app/api/webhooks/cashfree/route";
import { sanitizeCourseThumbnailUrl } from "@/lib/academic/course-catalog";
import {
  computeCashfreeWebhookSignature,
  fulfillVerifiedPaymentOrder,
  getCashfreeWebhookSecret,
  verifyCashfreeWebhookSignature,
} from "@/lib/payments/cashfree";
import {
  consumeSlidingWindowRateLimit,
  resetSlidingWindowRateLimits,
} from "@/lib/security/action-rate-limit";
import { NextRequest } from "next/server";

const TEST_SECRET = "a1b2c3d4e5f60718293a4b5c6d7e8f901234567890abcdef1234567890abcdef";
const TEST_USER_ID = "11111111-1111-4111-8111-111111111111";
const TEST_TOPIC_ID = "22222222-2222-4222-8222-222222222222";
const TEST_DEVICE_HASH = "f".repeat(64);

describe("Zero-Trust Security Primitives (crypto-edge)", () => {
  it("computes deterministic SHA-256 and HMAC-SHA256 digests and compares in constant time", async () => {
    const h1 = await sha256Hex("qoncepto-token-123");
    const h2 = await sha256Hex("qoncepto-token-123");
    const h3 = await sha256Hex("qoncepto-token-456");

    expect(h1).toHaveLength(64);
    expect(constantTimeEqual(h1, h2)).toBe(true);
    expect(constantTimeEqual(h1, h3)).toBe(false);
    expect(constantTimeEqual(h1, "short")).toBe(false);

    const mac1 = await hmacSha256Hex(TEST_SECRET, "payload");
    const mac2 = await hmacSha256Hex(TEST_SECRET, "payload");
    const mac3 = await hmacSha256Hex(TEST_SECRET, "tampered");
    expect(mac1).toHaveLength(64);
    expect(constantTimeEqual(mac1, mac2)).toBe(true);
    expect(constantTimeEqual(mac1, mac3)).toBe(false);
  });

  it("validates UUIDs strictly and rejects PostgREST filter-injection payloads", () => {
    expect(isValidUuidLike(TEST_USER_ID)).toBe(true);
    expect(isValidUuidLike("00000000-0000-0000-0000-000000000001")).toBe(true);
    expect(isValidUuidLike(`${TEST_USER_ID},is_active.eq.false`)).toBe(false);
    expect(isValidUuidLike("not-a-uuid")).toBe(false);
    expect(isValidUuidLike(null)).toBe(false);
  });

  it("escapes HTML special characters against reflected XSS", () => {
    expect(escapeHtml(`<img src=x onerror="alert('xss')">`)).toBe(
      "&lt;img src=x onerror=&quot;alert(&#39;xss&#39;)&quot;&gt;"
    );
  });
});

describe("Identity Verification & Tamper-Proof Single-Device Lock (device-session)", () => {
  it("blocks anonymous, unconfirmed, and disposable email accounts", () => {
    expect(
      checkVerifiedStudentIdentity({
        is_anonymous: true,
        email: "student@gmail.com",
        email_confirmed_at: "2026-01-01T00:00:00Z",
        phone: undefined,
        phone_confirmed_at: undefined,
      })
    ).toEqual({ ok: false, reason: "anonymous" });

    expect(
      checkVerifiedStudentIdentity({
        is_anonymous: false,
        email: "student@gmail.com",
        email_confirmed_at: undefined,
        phone: undefined,
        phone_confirmed_at: undefined,
      })
    ).toEqual({ ok: false, reason: "unconfirmed_email" });

    expect(
      checkVerifiedStudentIdentity({
        is_anonymous: false,
        email: "attacker@mailinator.com",
        email_confirmed_at: "2026-01-01T00:00:00Z",
        phone: undefined,
        phone_confirmed_at: undefined,
      })
    ).toEqual({ ok: false, reason: "disposable_email" });

    expect(
      checkVerifiedStudentIdentity({
        is_anonymous: false,
        email: "verified.student@gmail.com",
        email_confirmed_at: "2026-01-01T00:00:00Z",
        phone: undefined,
        phone_confirmed_at: undefined,
      })
    ).toEqual({ ok: true });
  });

  it("fails closed when app_metadata.active_device_hash is missing, revoked, or mismatched, and ignores client user_metadata", async () => {
    const rawToken = "a".repeat(64);
    const validHash = await sha256Hex(rawToken);

    // Direct GoTrue login (no app_metadata.active_device_hash) MUST fail closed
    // even if attacker wrote matching active_device_token into client-writable user_metadata!
    const spoofedUser = {
      app_metadata: {},
      user_metadata: { active_device_token: rawToken },
    };
    expect(await verifyUserDeviceSession(spoofedUser, rawToken)).toEqual({
      valid: false,
      reason: "missing_server_session",
    });

    // Signed-out session carries a "revoked:<random>" tombstone
    const revokedUser = {
      app_metadata: { active_device_hash: "revoked:deadbeef12345678" },
    };
    expect(await verifyUserDeviceSession(revokedUser, rawToken)).toEqual({
      valid: false,
      reason: "revoked",
    });

    // Valid app_metadata hash with missing cookie
    const activeUser = {
      app_metadata: { active_device_hash: validHash },
    };
    expect(await verifyUserDeviceSession(activeUser, null)).toEqual({
      valid: false,
      reason: "missing_cookie",
    });

    // Valid app_metadata hash with wrong cookie (replaced device)
    expect(await verifyUserDeviceSession(activeUser, "b".repeat(64))).toEqual({
      valid: false,
      reason: "mismatch",
    });

    // Valid app_metadata hash with exact matching cookie
    expect(await verifyUserDeviceSession(activeUser, rawToken)).toEqual({
      valid: true,
      deviceHash: validHash,
    });
  });

  it("signs and verifies HttpOnly recovery grant tokens and feedback cooldown tokens", async () => {
    const grant = await createRecoveryGrantToken(TEST_USER_ID);
    expect(await verifyRecoveryGrantToken(grant, TEST_USER_ID)).toBe(true);
    expect(await verifyRecoveryGrantToken(grant, TEST_TOPIC_ID)).toBe(false);
    expect(await verifyRecoveryGrantToken(`${grant}tampered`, TEST_USER_ID)).toBe(
      false
    );

    const cooldown = await createSignedCooldownToken(TEST_USER_ID, 60);
    const active = await verifySignedCooldownActive(cooldown, TEST_USER_ID);
    expect(active.active).toBe(true);
    expect(active.remainingSeconds).toBeGreaterThan(0);

    const wrongUser = await verifySignedCooldownActive(cooldown, TEST_TOPIC_ID);
    expect(wrongUser.active).toBe(false);
  });

  it("matches Supabase auth session cookies while excluding PKCE code-verifier cookies", () => {
    expect(isSupabaseSessionCookieName("sb-hkgpbrkchtpjedrjbcwe-auth-token")).toBe(true);
    expect(isSupabaseSessionCookieName("sb-hkgpbrkchtpjedrjbcwe-auth-token.0")).toBe(true);
    expect(isSupabaseSessionCookieName("sb-hkgpbrkchtpjedrjbcwe-auth-token.1")).toBe(true);

    // PKCE verifier cookies MUST NOT be treated as active auth session cookies
    expect(
      isSupabaseSessionCookieName("sb-hkgpbrkchtpjedrjbcwe-auth-token-code-verifier")
    ).toBe(false);
    expect(
      isSupabaseSessionCookieName("sb-hkgpbrkchtpjedrjbcwe-auth-token-flows-code-verifier")
    ).toBe(false);
    expect(
      isSupabaseSessionCookieName(
        "sb-hkgpbrkchtpjedrjbcwe-auth-token-flow-faaf910f1b2199e6a4fcddfeccd11a86-code-verifier"
      )
    ).toBe(false);
    expect(isSupabaseSessionCookieName("qoncepto_device_token")).toBe(false);
  });
});

describe("DRM Tickets (drm-ticket)", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.unstubAllEnvs();
  });

  it("verifies device-bound tickets, rejects tampering/cross-user/cross-device/replay, and enforces nonce burn", () => {
    vi.stubEnv("DRM_SIGNING_SECRET", TEST_SECRET);

    const ticket = createDrmStreamTicket({
      userId: TEST_USER_ID,
      deviceToken: TEST_DEVICE_HASH,
      topicId: TEST_TOPIC_ID,
      intent: "view",
      ttlSeconds: 60,
    });

    // Wrong user rejected
    expect(
      verifyAndConsumeDrmTicket({
        ticket,
        expectedUserId: "33333333-3333-4333-8333-333333333333",
        expectedDeviceToken: TEST_DEVICE_HASH,
        expectedTopicId: TEST_TOPIC_ID,
        expectedIntent: "view",
        consumeNonce: false,
      }).valid
    ).toBe(false);

    // Wrong device hash rejected
    expect(
      verifyAndConsumeDrmTicket({
        ticket,
        expectedUserId: TEST_USER_ID,
        expectedDeviceToken: "e".repeat(64),
        expectedTopicId: TEST_TOPIC_ID,
        expectedIntent: "view",
        consumeNonce: false,
      }).valid
    ).toBe(false);

    // Wrong intent rejected
    expect(
      verifyAndConsumeDrmTicket({
        ticket,
        expectedUserId: TEST_USER_ID,
        expectedDeviceToken: TEST_DEVICE_HASH,
        expectedTopicId: TEST_TOPIC_ID,
        expectedIntent: "video",
        consumeNonce: false,
      }).valid
    ).toBe(false);

    // Tampered signature rejected
    expect(
      verifyAndConsumeDrmTicket({
        ticket: `${ticket.slice(0, -4)}XXXX`,
        expectedUserId: TEST_USER_ID,
        expectedDeviceToken: TEST_DEVICE_HASH,
        expectedTopicId: TEST_TOPIC_ID,
        expectedIntent: "view",
        consumeNonce: false,
      }).valid
    ).toBe(false);

    // First valid consumption succeeds
    expect(
      verifyAndConsumeDrmTicket({
        ticket,
        expectedUserId: TEST_USER_ID,
        expectedDeviceToken: TEST_DEVICE_HASH,
        expectedTopicId: TEST_TOPIC_ID,
        expectedIntent: "view",
        consumeNonce: true,
      }).valid
    ).toBe(true);

    // Replay of consumed one-time ticket is blocked
    expect(
      verifyAndConsumeDrmTicket({
        ticket,
        expectedUserId: TEST_USER_ID,
        expectedDeviceToken: TEST_DEVICE_HASH,
        expectedTopicId: TEST_TOPIC_ID,
        expectedIntent: "view",
        consumeNonce: true,
      }).valid
    ).toBe(false);
  });

  it("fails closed in production when DRM_SIGNING_SECRET is missing or shorter than 32 chars", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("DRM_SIGNING_SECRET", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_public_key_value_should_never_be_used");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", TEST_SECRET);

    expect(() => getDrmSigningSecret()).toThrow(/DRM_SIGNING_SECRET/);

    vi.stubEnv("DRM_SIGNING_SECRET", "too-short-secret");
    expect(() => getDrmSigningSecret()).toThrow(/DRM_SIGNING_SECRET/);

    vi.stubEnv("DRM_SIGNING_SECRET", TEST_SECRET);
    expect(getDrmSigningSecret()).toBe(TEST_SECRET);
  });

  it("encrypts unit PDF bytes with per-ticket AES-256-GCM, hides %PDF magic bytes, and round-trips via Web Crypto", async () => {
    vi.stubEnv("DRM_SIGNING_SECRET", TEST_SECRET);

    const ticketA = createDrmStreamTicket({
      userId: TEST_USER_ID,
      deviceToken: TEST_DEVICE_HASH,
      topicId: TEST_TOPIC_ID,
      intent: "unit_view",
      ttlSeconds: 60,
    });
    const ticketB = createDrmStreamTicket({
      userId: TEST_USER_ID,
      deviceToken: TEST_DEVICE_HASH,
      topicId: TEST_TOPIC_ID,
      intent: "unit_view",
      ttlSeconds: 60,
    });

    const keyA = deriveTicketAesKeyHex(ticketA);
    const keyB = deriveTicketAesKeyHex(ticketB);
    expect(keyA).toHaveLength(64);
    expect(keyA).not.toBe(keyB);

    const samplePdf = new TextEncoder().encode(
      "%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF"
    );
    const encrypted = encryptPdfPayload(samplePdf, keyA);

    // Must not start with %PDF or contain plaintext PDF markers
    expect(encrypted.subarray(0, 5).toString("utf8")).not.toBe("%PDF-");
    expect(encrypted.toString("utf8")).not.toContain("%PDF-1.7");
    expect(encrypted.byteLength).toBe(12 + samplePdf.byteLength + 16);

    // Browser Web Crypto AES-GCM decryption round-trip succeeds with matching key
    const iv = new Uint8Array(encrypted.subarray(0, 12));
    const cipherWithTag = new Uint8Array(encrypted.subarray(12));
    const rawKeyA = new Uint8Array(Buffer.from(keyA, "hex"));
    const cryptoKeyA = await globalThis.crypto.subtle.importKey(
      "raw",
      rawKeyA,
      { name: "AES-GCM" },
      false,
      ["decrypt"]
    );
    const decrypted = new Uint8Array(
      await globalThis.crypto.subtle.decrypt(
        { name: "AES-GCM", iv },
        cryptoKeyA,
        cipherWithTag
      )
    );
    expect(Buffer.from(decrypted).toString("utf8")).toBe(
      "%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF"
    );

    // Wrong ticket key must fail AES-GCM authentication
    const rawKeyB = new Uint8Array(Buffer.from(keyB, "hex"));
    const cryptoKeyB = await globalThis.crypto.subtle.importKey(
      "raw",
      rawKeyB,
      { name: "AES-GCM" },
      false,
      ["decrypt"]
    );
    await expect(
      globalThis.crypto.subtle.decrypt(
        { name: "AES-GCM", iv },
        cryptoKeyB,
        cipherWithTag
      )
    ).rejects.toThrow();

    // Tampered ciphertext byte must fail AES-GCM authentication
    const tampered = new Uint8Array(cipherWithTag);
    tampered[0] ^= 0xff;
    await expect(
      globalThis.crypto.subtle.decrypt(
        { name: "AES-GCM", iv },
        cryptoKeyA,
        tampered
      )
    ).rejects.toThrow();
  });
});

describe("HLS Manifest Rewriting & Gatekeeper URL Signing (hls-manifest)", () => {
  it("rewrites .ts, .m4s, .mp4, and #EXT-X-KEY / #EXT-X-MAP URIs while blocking traversal", () => {
    expect(isSafeHlsSegmentName("seg_001.ts")).toBe(true);
    expect(isSafeHlsSegmentName("init.mp4")).toBe(true);
    expect(isSafeHlsSegmentName("enc.key")).toBe(true);
    expect(isSafeHlsSegmentName("../secret.key")).toBe(false);
    expect(isSafeHlsSegmentName("notes.pdf")).toBe(false);

    const manifest = [
      "#EXTM3U",
      '#EXT-X-KEY:METHOD=AES-128,URI="enc.key",IV=0x1234',
      '#EXT-X-MAP:URI="init.mp4"',
      "#EXTINF:6.0,",
      "chunk_001.m4s",
      "#EXTINF:6.0,",
      "chunk_002.ts",
      "#EXT-X-ENDLIST",
    ].join("\n");

    const rewritten = rewriteHlsManifestSegments(manifest, TEST_TOPIC_ID, "tkt123");
    expect(rewritten).toContain(
      `URI="/api/notes/video/${TEST_TOPIC_ID}?intent=video&ticket=tkt123&segment=enc.key"`
    );
    expect(rewritten).toContain(
      `URI="/api/notes/video/${TEST_TOPIC_ID}?intent=video&ticket=tkt123&segment=init.mp4"`
    );
    expect(rewritten).toContain(
      `/api/notes/video/${TEST_TOPIC_ID}?intent=video&ticket=tkt123&segment=chunk_001.m4s`
    );
    expect(rewritten).toContain(
      `/api/notes/video/${TEST_TOPIC_ID}?intent=video&ticket=tkt123&segment=chunk_002.ts`
    );
  });

  it("refuses to sign gatekeeper URLs with short or missing secrets", () => {
    expect(() =>
      signMediaGatekeeperUrl({
        baseUrl: "https://media.qoncepto.com",
        storagePath: "makaut/cs101/unit1/playlist.m3u8",
        secret: "short",
      })
    ).toThrow(/MEDIA_SIGNING_SECRET/);
  });
});

describe("Cloudflare Media Gatekeeper Worker (workers/media-gatekeeper)", () => {
  const originalCaches = (globalThis as unknown as { caches?: unknown }).caches;

  afterEach(() => {
    (globalThis as unknown as { caches?: unknown }).caches = originalCaches;
  });

  function createMockEnv(overrides?: Partial<{ ALLOWED_ORIGIN: string; MEDIA_SIGNING_SECRET: string }>) {
    const store = new Map<string, Uint8Array>([
      [
        "makaut/cs101/lecture1/playlist.m3u8",
        new TextEncoder().encode("#EXTM3U\n#EXTINF:6.0,\nseg0.ts\n#EXT-X-ENDLIST\n"),
      ],
      [
        "makaut/cs101/lecture1/v1/master.m3u8",
        new TextEncoder().encode(
          "#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=2600000,RESOLUTION=1280x720\n720p.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=1100000,RESOLUTION=854x480\n480p.m3u8\n"
        ),
      ],
      [
        "makaut/cs101/lecture1/v1/720p.m3u8",
        new TextEncoder().encode("#EXTM3U\n#EXTINF:6.0,\n720p_00001.ts\n#EXT-X-ENDLIST\n"),
      ],
      [
        "makaut/cs101/lecture2/v1/720p.m3u8",
        new TextEncoder().encode("#EXTM3U\n#EXTINF:6.0,\n720p_00001.ts\n#EXT-X-ENDLIST\n"),
      ],
      ["makaut/cs101/lecture1/seg0.ts", new Uint8Array([0x47, 0x40, 0x11, 0x10])],
      ["makaut/cs101/lecture1/enc.key", new Uint8Array(16).fill(0xab)],
    ]);

    return {
      MEDIA_SIGNING_SECRET: TEST_SECRET,
      ALLOWED_ORIGIN: "https://qoncepto.com",
      MEDIA_BUCKET: {
        async get(key: string) {
          const bytes = store.get(key);
          if (!bytes) return null;
          return {
            size: bytes.byteLength,
            body: new ReadableStream<Uint8Array>({
              start(controller) {
                controller.enqueue(bytes);
                controller.close();
              },
            }),
          };
        },
      },
      ...overrides,
    };
  }

  function createMockCache() {
    const cacheMap = new Map<string, { status: number; headers: Headers; bytes: Uint8Array }>();
    const putKeys: string[] = [];

    const mockDefaultCache = {
      async match(req: Request) {
        const entry = cacheMap.get(req.url);
        if (!entry) return undefined;
        return new Response(new Uint8Array(entry.bytes), {
          status: entry.status,
          headers: new Headers(entry.headers),
        });
      },
      async put(req: Request, res: Response) {
        putKeys.push(req.url);
        const buf = new Uint8Array(await res.arrayBuffer());
        cacheMap.set(req.url, {
          status: res.status,
          headers: new Headers(res.headers),
          bytes: buf,
        });
      },
    };

    (
      globalThis as unknown as {
        caches: {
          default: typeof mockDefaultCache;
          open: (name: string) => Promise<typeof mockDefaultCache>;
        };
      }
    ).caches = {
      default: mockDefaultCache,
      open: async () => mockDefaultCache,
    };

    return { cacheMap, putKeys };
  }

  const CHROME_UA =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36";

  it("blocks unauthenticated requests to cached .ts segments (fixes P0-1 cache auth bypass) and NEVER caches .key files", async () => {
    const env = createMockEnv();
    const { putKeys } = createMockCache();
    const pending: Promise<unknown>[] = [];
    const ctx = { waitUntil: (p: Promise<unknown>) => pending.push(p) };

    // 1. Authorized student fetches signed .m3u8 playlist -> receives UA-bound HttpOnly video_session cookie
    const signedUrl = signMediaGatekeeperUrl({
      baseUrl: "https://media.qoncepto.com",
      storagePath: "makaut/cs101/lecture1/playlist.m3u8",
      ttlSeconds: 20,
      secret: TEST_SECRET,
      userAgent: CHROME_UA,
    });

    const playlistRes = await mediaGatekeeperWorker.fetch(
      new Request(signedUrl, {
        headers: { Origin: "https://qoncepto.com", "User-Agent": CHROME_UA },
      }),
      env,
      ctx
    );
    expect(playlistRes.status).toBe(200);
    const setCookie = playlistRes.headers.get("Set-Cookie") || "";
    expect(setCookie).toContain("video_session=");
    expect(setCookie).toContain("HttpOnly");
    const sessionCookiePair = setCookie.split(";")[0];

    // 1b. FFmpeg pasting the exact copied playlist URL -> instant 403 (CLI UA + missing Origin + burned token)
    const ffmpegRes = await mediaGatekeeperWorker.fetch(
      new Request(signedUrl, {
        headers: { "User-Agent": "Lavf/63.24.100" },
      }),
      env,
      ctx
    );
    expect(ffmpegRes.status).toBe(403);

    // 1c. Replaying the burned playlist URL even with spoofed Origin + matching Chrome UA (no cookie) -> instant 403!
    const replayNoCookieRes = await mediaGatekeeperWorker.fetch(
      new Request(signedUrl, {
        headers: { Origin: "https://qoncepto.com", "User-Agent": CHROME_UA },
      }),
      env,
      ctx
    );
    expect(replayNoCookieRes.status).toBe(403);

    // 1d. Safari 2nd internal probe WITH the valid HttpOnly cookie + matching UA + Referer -> 200 OK
    const safariSecondProbeRes = await mediaGatekeeperWorker.fetch(
      new Request(signedUrl, {
        headers: {
          Referer: "https://qoncepto.com/app/subjects/1/videos/9/topic",
          "User-Agent": CHROME_UA,
          Cookie: sessionCookiePair,
        },
      }),
      env,
      ctx
    );
    expect(safariSecondProbeRes.status).toBe(200);

    // 2. Authorized student fetches seg0.ts -> 200 OK, populates internal edge cache, returns private no-store to client
    const authedSegRes = await mediaGatekeeperWorker.fetch(
      new Request("https://media.qoncepto.com/makaut/cs101/lecture1/seg0.ts", {
        headers: {
          Cookie: sessionCookiePair,
          Origin: "https://qoncepto.com",
          "User-Agent": CHROME_UA,
        },
      }),
      env,
      ctx
    );
    expect(authedSegRes.status).toBe(200);
    expect(authedSegRes.headers.get("X-Qoncepto-Cache")).toBe("MISS");
    expect(authedSegRes.headers.get("Cache-Control")).toContain("private");
    expect(authedSegRes.headers.get("Cache-Control")).toContain("no-store");
    await authedSegRes.arrayBuffer();
    await Promise.all(pending);
    expect(
      putKeys.some(
        (k) =>
          k === "https://qoncepto.com/__r2_cache/media/makaut/cs101/lecture1/seg0.ts"
      )
    ).toBe(true);

    // 2b. Second authorized fetch of seg0.ts -> 200 OK served from Edge Cache (HIT)
    const cachedSegRes = await mediaGatekeeperWorker.fetch(
      new Request("https://media.qoncepto.com/makaut/cs101/lecture1/seg0.ts", {
        headers: {
          Cookie: sessionCookiePair,
          Origin: "https://qoncepto.com",
          "User-Agent": CHROME_UA,
        },
      }),
      env,
      ctx
    );
    expect(cachedSegRes.status).toBe(200);
    expect(cachedSegRes.headers.get("X-Qoncepto-Cache")).toBe("HIT");
    await cachedSegRes.arrayBuffer();

    // 2c. Stolen cookie used from a different User-Agent -> 403!
    const wrongUaCookieRes = await mediaGatekeeperWorker.fetch(
      new Request("https://media.qoncepto.com/makaut/cs101/lecture1/seg0.ts", {
        headers: {
          Cookie: sessionCookiePair,
          Origin: "https://qoncepto.com",
          "User-Agent": "Mozilla/5.0 Firefox/132.0",
        },
      }),
      env,
      ctx
    );
    expect(wrongUaCookieRes.status).toBe(403);

    // 2d. Direct browser tab navigation (`Sec-Fetch-Mode: navigate`) MUST return 403 even with valid cookie
    const directTabRes = await mediaGatekeeperWorker.fetch(
      new Request("https://media.qoncepto.com/makaut/cs101/lecture1/seg0.ts", {
        headers: {
          Cookie: sessionCookiePair,
          Origin: "https://qoncepto.com",
          "User-Agent": CHROME_UA,
          "Sec-Fetch-Mode": "navigate",
          "Sec-Fetch-Dest": "document",
        },
      }),
      env,
      ctx
    );
    expect(directTabRes.status).toBe(403);

    // 3. Unauthenticated attacker requests the NOW-CACHED seg0.ts -> MUST return 403 (NOT 200!)
    const unauthSegRes = await mediaGatekeeperWorker.fetch(
      new Request("https://media.qoncepto.com/makaut/cs101/lecture1/seg0.ts", {
        headers: { Origin: "https://qoncepto.com", "User-Agent": CHROME_UA },
      }),
      env,
      ctx
    );
    expect(unauthSegRes.status).toBe(403);

    // 4. Authorized student fetches enc.key -> 200 OK, NEVER stored in edge cache
    const authedKeyRes = await mediaGatekeeperWorker.fetch(
      new Request("https://media.qoncepto.com/makaut/cs101/lecture1/enc.key", {
        headers: {
          Cookie: sessionCookiePair,
          Origin: "https://qoncepto.com",
          "User-Agent": CHROME_UA,
        },
      }),
      env,
      ctx
    );
    expect(authedKeyRes.status).toBe(200);
    expect(authedKeyRes.headers.get("X-Qoncepto-Cache")).toBe("BYPASS");
    expect(authedKeyRes.headers.get("Cache-Control")).toContain("no-store");
    await authedKeyRes.arrayBuffer();
    expect(putKeys.some((k) => k.endsWith("/enc.key"))).toBe(false);

    // 5. Unauthenticated request to enc.key -> 403
    const unauthKeyRes = await mediaGatekeeperWorker.fetch(
      new Request("https://media.qoncepto.com/makaut/cs101/lecture1/enc.key", {
        headers: { Origin: "https://qoncepto.com", "User-Agent": CHROME_UA },
      }),
      env,
      ctx
    );
    expect(unauthKeyRes.status).toBe(403);
  });

  it("blocks wildcard CORS credentials, encoded path traversal, and missing signing secret", async () => {
    const ctx = { waitUntil: () => {} };

    // Missing/weak secret fails closed with 500
    const badSecretEnv = createMockEnv({ MEDIA_SIGNING_SECRET: "short" });
    const res500 = await mediaGatekeeperWorker.fetch(
      new Request("https://media.qoncepto.com/makaut/cs101/lecture1/seg0.ts", {
        headers: { Origin: "https://qoncepto.com", "User-Agent": CHROME_UA },
      }),
      badSecretEnv,
      ctx
    );
    expect(res500.status).toBe(500);

    // Wildcard ALLOWED_ORIGIN must NEVER reflect Access-Control-Allow-Credentials: true
    const wildcardEnv = createMockEnv({ ALLOWED_ORIGIN: "*" });
    const corsRes = await mediaGatekeeperWorker.fetch(
      new Request("https://media.qoncepto.com/makaut/cs101/lecture1/seg0.ts", {
        method: "OPTIONS",
        headers: { Origin: "https://evil.example" },
      }),
      wildcardEnv,
      ctx
    );
    expect(corsRes.headers.get("Access-Control-Allow-Origin")).toBeNull();
    expect(corsRes.headers.get("Access-Control-Allow-Credentials")).toBeNull();

    // Encoded traversal (%2f / %252e%252e) returns 400
    const env = createMockEnv();
    const traversalRes = await mediaGatekeeperWorker.fetch(
      new Request("https://media.qoncepto.com/makaut/..%2fsecret.key", {
        headers: { Origin: "https://qoncepto.com", "User-Agent": CHROME_UA },
      }),
      env,
      ctx
    );
    expect(traversalRes.status).toBe(400);
  });

  it("authorizes ABR child playlists (720p.m3u8) via scoped video_session cookie while blocking cross-lecture replay and tampered tokens", async () => {
    const env = createMockEnv({
      ALLOWED_ORIGIN: "https://qoncepto.com,https://studio.qoncepto.com",
    });
    const ctx = { waitUntil: () => {} };

    // 1. Master playlist signed fetch from Studio verification player
    const signedMasterUrl = signMediaGatekeeperUrl({
      baseUrl: "https://media.qoncepto.com",
      storagePath: "makaut/cs101/lecture1/v1/master.m3u8",
      ttlSeconds: 20,
      secret: TEST_SECRET,
      userAgent: CHROME_UA,
    });

    const masterRes = await mediaGatekeeperWorker.fetch(
      new Request(signedMasterUrl, {
        headers: {
          Origin: "https://studio.qoncepto.com",
          "User-Agent": CHROME_UA,
        },
      }),
      env,
      ctx
    );
    expect(masterRes.status).toBe(200);
    expect(masterRes.headers.get("Access-Control-Allow-Origin")).toBe(
      "https://studio.qoncepto.com"
    );
    const cookiePair = (masterRes.headers.get("Set-Cookie") || "").split(";")[0];
    expect(cookiePair).toContain("video_session=");

    // 2. Child 720p.m3u8 in the same v1/ folder succeeds using only the scoped cookie
    const child720Res = await mediaGatekeeperWorker.fetch(
      new Request("https://media.qoncepto.com/makaut/cs101/lecture1/v1/720p.m3u8", {
        headers: {
          Cookie: cookiePair,
          Origin: "https://studio.qoncepto.com",
          "User-Agent": CHROME_UA,
        },
      }),
      env,
      ctx
    );
    expect(child720Res.status).toBe(200);
    expect(child720Res.headers.get("Set-Cookie")).toBeNull();

    // 3. Unauthenticated request to child 720p.m3u8 without cookie -> 403
    const unauthChildRes = await mediaGatekeeperWorker.fetch(
      new Request("https://media.qoncepto.com/makaut/cs101/lecture1/v1/720p.m3u8", {
        headers: {
          Origin: "https://studio.qoncepto.com",
          "User-Agent": CHROME_UA,
        },
      }),
      env,
      ctx
    );
    expect(unauthChildRes.status).toBe(403);

    // 4. Cross-lecture cookie replay on lecture2/v1/720p.m3u8 -> 403
    const crossLectureRes = await mediaGatekeeperWorker.fetch(
      new Request("https://media.qoncepto.com/makaut/cs101/lecture2/v1/720p.m3u8", {
        headers: {
          Cookie: cookiePair,
          Origin: "https://studio.qoncepto.com",
          "User-Agent": CHROME_UA,
        },
      }),
      env,
      ctx
    );
    expect(crossLectureRes.status).toBe(403);

    // 5. Tampered ?token= query parameter MUST fail closed even if valid cookie is present
    const tamperedQueryRes = await mediaGatekeeperWorker.fetch(
      new Request(
        "https://media.qoncepto.com/makaut/cs101/lecture1/v1/720p.m3u8?token=bad&exp=9999999999&n=12345678",
        {
          headers: {
            Cookie: cookiePair,
            Origin: "https://studio.qoncepto.com",
            "User-Agent": CHROME_UA,
          },
        }
      ),
      env,
      ctx
    );
    expect(tamperedQueryRes.status).toBe(403);
  });
});

describe("Unit PDF Route Zero-Download Enforcement (/api/notes/unit-pdf/[unitId])", () => {
  it("permanently blocks ?intent=download and direct navigation requests with 403", async () => {
    const unitDownloadReq = new NextRequest(
      `https://qoncepto.com/api/notes/unit-pdf/${TEST_TOPIC_ID}?intent=download&ticket=fake`,
      {
        headers: {
          "x-qoncepto-viewer": "1",
        },
      }
    );
    const unitDownloadRes = await unitPdfRouteGet(unitDownloadReq, {
      params: Promise.resolve({ unitId: TEST_TOPIC_ID }),
    });
    expect(unitDownloadRes.status).toBe(403);

    const unitDirectNavReq = new NextRequest(
      `https://qoncepto.com/api/notes/unit-pdf/${TEST_TOPIC_ID}?intent=unit_view&ticket=fake`,
      {
        headers: {
          "sec-fetch-mode": "navigate",
        },
      }
    );
    const unitDirectNavRes = await unitPdfRouteGet(unitDirectNavReq, {
      params: Promise.resolve({ unitId: TEST_TOPIC_ID }),
    });
    expect(unitDirectNavRes.status).toBe(403);
  });
});

describe("Transient Supabase Auth Error Classification", () => {
  it("treats network blips, 5xx/526, 429, and refresh-token races as transient without evicting sessions", () => {
    expect(
      isTransientSupabaseAuthError({
        name: "AuthRetryableFetchError",
        status: 0,
        message: "Failed to fetch",
      })
    ).toBe(true);
    expect(isTransientSupabaseAuthError({ status: 526, message: "Invalid SSL" })).toBe(true);
    expect(isTransientSupabaseAuthError({ status: 503, message: "Service unavailable" })).toBe(true);
    expect(
      isTransientSupabaseAuthError({
        status: 429,
        code: "over_request_rate_limit",
        message: "Rate limit exceeded",
      })
    ).toBe(true);
    expect(
      isTransientSupabaseAuthError({
        status: 400,
        code: "refresh_token_already_used",
        message: "Invalid Refresh Token: Already Used",
      })
    ).toBe(true);
  });

  it("never misclassifies genuine credential or revoked-session rejections as transient", () => {
    expect(
      isTransientSupabaseAuthError({
        status: 400,
        code: "invalid_credentials",
        message: "Invalid login credentials",
      })
    ).toBe(false);
    expect(
      isTransientSupabaseAuthError({
        status: 401,
        code: "bad_jwt",
        message: "invalid JWT: token is expired",
      })
    ).toBe(false);
    expect(
      isTransientSupabaseAuthError({
        status: 403,
        code: "session_not_found",
        message: "Session from session_id claim in JWT does not exist",
      })
    ).toBe(false);
  });
});

describe("Cashfree Webhook Verification, Thumbnail Sanitization & Rate Limiting", () => {
  it("verifies valid Cashfree HMAC-SHA256 Base64 webhook signatures and rejects tampered or replayed payloads", async () => {
    const rawBody = JSON.stringify({
      type: "PAYMENT_SUCCESS_WEBHOOK",
      data: { order: { order_id: "qnc_test_123", order_amount: 599 } },
    });
    const nowMs = 1_766_500_000_000;
    const timestamp = String(nowMs);
    const sig = await computeCashfreeWebhookSignature({
      rawBody,
      timestamp,
      secretKey: TEST_SECRET,
    });

    // Valid signature within replay window
    expect(
      (
        await verifyCashfreeWebhookSignature({
          rawBody,
          timestamp,
          signature: sig,
          secretKey: TEST_SECRET,
          nowMs: nowMs + 5_000,
        })
      ).valid
    ).toBe(true);

    // Tampered body rejected
    expect(
      (
        await verifyCashfreeWebhookSignature({
          rawBody: rawBody.replace("599", "1"),
          timestamp,
          signature: sig,
          secretKey: TEST_SECRET,
          nowMs: nowMs + 5_000,
        })
      ).valid
    ).toBe(false);

    // Stale timestamp (> 5 minutes) rejected
    expect(
      (
        await verifyCashfreeWebhookSignature({
          rawBody,
          timestamp,
          signature: sig,
          secretKey: TEST_SECRET,
          nowMs: nowMs + 400_000,
        })
      ).valid
    ).toBe(false);
  });

  it("enforces HTTPS-only course thumbnail URLs and optional origin pinning", () => {
    expect(
      sanitizeCourseThumbnailUrl("https://cdn.qoncepto.com/courses/sem1.webp", null)
    ).toBe("https://cdn.qoncepto.com/courses/sem1.webp");
    expect(sanitizeCourseThumbnailUrl("http://cdn.qoncepto.com/sem1.webp", null)).toBeNull();
    expect(sanitizeCourseThumbnailUrl("javascript:alert(1)", null)).toBeNull();
    expect(sanitizeCourseThumbnailUrl("data:image/svg+xml,<svg/>", null)).toBeNull();
    expect(
      sanitizeCourseThumbnailUrl(
        "https://evil.example/sem1.webp",
        "https://cdn.qoncepto.com"
      )
    ).toBeNull();
  });

  it("throttles requests above sliding-window limit and recovers after window expiry", () => {
    resetSlidingWindowRateLimits();
    const t0 = 1_766_500_000_000;

    expect(
      consumeSlidingWindowRateLimit({
        namespace: "checkout_init",
        identifier: TEST_USER_ID,
        limit: 2,
        windowSeconds: 60,
        nowMs: t0,
      }).allowed
    ).toBe(true);
    expect(
      consumeSlidingWindowRateLimit({
        namespace: "checkout_init",
        identifier: TEST_USER_ID,
        limit: 2,
        windowSeconds: 60,
        nowMs: t0 + 1_000,
      }).allowed
    ).toBe(true);
    expect(
      consumeSlidingWindowRateLimit({
        namespace: "checkout_init",
        identifier: TEST_USER_ID,
        limit: 2,
        windowSeconds: 60,
        nowMs: t0 + 2_000,
      }).allowed
    ).toBe(false);
    expect(
      consumeSlidingWindowRateLimit({
        namespace: "checkout_init",
        identifier: TEST_USER_ID,
        limit: 2,
        windowSeconds: 60,
        nowMs: t0 + 61_000,
      }).allowed
    ).toBe(true);
  });

  it("prefers dedicated CASHFREE_WEBHOOK_SECRET and rejects blank payment IDs before DB calls", async () => {
    const config = {
      appId: "app_test",
      secretKey: "api_secret_fallback",
      env: "sandbox" as const,
      apiBaseUrl: "https://sandbox.cashfree.com/pg",
      apiVersion: "2023-08-01",
    };

    vi.stubEnv("CASHFREE_WEBHOOK_SECRET", "");
    expect(getCashfreeWebhookSecret(config)).toBe("api_secret_fallback");

    vi.stubEnv("CASHFREE_WEBHOOK_SECRET", "dedicated_wh_secret");
    expect(getCashfreeWebhookSecret(config)).toBe("dedicated_wh_secret");
    vi.unstubAllEnvs();

    const missingIdRes = await fulfillVerifiedPaymentOrder({
      merchantOrderId: "qnc_test_order_1",
      providerPaymentId: "   ",
      verifiedAmountPaise: 59900,
      verifiedCurrency: "INR",
      expectedProviderEnv: "sandbox",
    });
    expect(missingIdRes).toEqual({ ok: false, reason: "missing_payment_id" });
  });

  it("rejects oversized (>64 KB) Cashfree webhooks with 413 and missing cf_payment_id with 400", async () => {
    vi.stubEnv("CASHFREE_APP_ID", "app_test");
    vi.stubEnv("CASHFREE_SECRET_KEY", TEST_SECRET);
    vi.stubEnv("CASHFREE_ENV", "sandbox");
    vi.stubEnv("CASHFREE_WEBHOOK_SECRET", "");

    try {
      const oversizedBody = "x".repeat(70 * 1024);
      const bigReq = new NextRequest("https://qoncepto.com/api/webhooks/cashfree", {
        method: "POST",
        body: oversizedBody,
        headers: { "content-type": "application/json" },
      });
      const bigRes = await cashfreeWebhookPost(bigReq);
      expect(bigRes.status).toBe(413);

      const missingPayIdBody = JSON.stringify({
        type: "PAYMENT_SUCCESS_WEBHOOK",
        data: {
          order: { order_id: "qnc_missing_pid_1", order_amount: 599, order_currency: "INR" },
          payment: { payment_status: "SUCCESS", payment_amount: 599, payment_currency: "INR" },
        },
      });
      const ts = String(Date.now());
      const sig = await computeCashfreeWebhookSignature({
        rawBody: missingPayIdBody,
        timestamp: ts,
        secretKey: TEST_SECRET,
      });
      const req = new NextRequest("https://qoncepto.com/api/webhooks/cashfree", {
        method: "POST",
        body: missingPayIdBody,
        headers: {
          "content-type": "application/json",
          "x-webhook-timestamp": ts,
          "x-webhook-signature": sig,
        },
      });
      const res = await cashfreeWebhookPost(req);
      expect(res.status).toBe(400);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
