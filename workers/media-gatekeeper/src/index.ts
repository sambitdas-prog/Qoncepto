interface R2ObjectBodyLike {
  body: ReadableStream<Uint8Array> | null;
  size?: number;
}

interface R2BucketLike {
  get(key: string): Promise<R2ObjectBodyLike | null>;
}

interface ExecutionContextLike {
  waitUntil(promise: Promise<unknown>): void;
}

export interface Env {
  MEDIA_BUCKET: R2BucketLike;
  MEDIA_SIGNING_SECRET: string;
  ALLOWED_ORIGIN: string;
}

const SEGMENT_CACHE_TTL_SECONDS = 2592000; // 30 days
const MIN_SIGNING_SECRET_LENGTH = 32;
const SAFE_MEDIA_PATH_REGEX = /^[a-zA-Z0-9/_.-]+$/;

function parseAllowedOrigins(rawAllowed: string | undefined): Set<string> {
  const origins = new Set<string>();
  if (!rawAllowed) return origins;
  for (const part of rawAllowed.split(",")) {
    const trimmed = part.trim();
    if (!trimmed || trimmed === "*") continue;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === "https:" || parsed.protocol === "http:") {
        origins.add(parsed.origin);
      }
    } catch {
      // Ignore malformed origin entries
    }
  }
  return origins;
}

/**
 * Strictly validates `Origin` against an explicit allowlist.
 * NEVER reflects arbitrary origins when `ALLOWED_ORIGIN === "*"` alongside
 * `Access-Control-Allow-Credentials: true`.
 */
function buildCorsHeaders(
  request: Request,
  allowedOriginRaw: string | undefined
): Headers {
  const origin = request.headers.get("Origin");
  const headers = new Headers();
  const allowedOrigins = parseAllowedOrigins(allowedOriginRaw);

  if (origin && allowedOrigins.has(origin)) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Access-Control-Allow-Credentials", "true");
    headers.set("Vary", "Origin");
  }

  headers.set("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
  headers.set("Access-Control-Allow-Headers", "Range, Content-Type");
  return headers;
}

function getLecturePrefix(pathname: string): string {
  const idx = pathname.lastIndexOf("/");
  if (idx <= 0) return "/";
  return pathname.slice(0, idx + 1);
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function signHmacHex(secret: string, message: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(message));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function parseCookie(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === name) {
      return rest.join("=");
    }
  }
  return null;
}

async function verifySessionCookie(
  cookieValue: string | null,
  lecturePrefix: string,
  secret: string
): Promise<boolean> {
  if (!cookieValue) return false;
  const parts = cookieValue.split(".");
  if (parts.length !== 2) return false;
  const [expStr, providedSig] = parts;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || Math.floor(Date.now() / 1000) > exp) {
    return false;
  }
  const expectedSig = await signHmacHex(
    secret,
    `cookie:${lecturePrefix}:${expStr}`
  );
  return constantTimeEqual(providedSig, expectedSig);
}

const worker = {
  async fetch(
    request: Request,
    env: Env,
    ctx: ExecutionContextLike
  ): Promise<Response> {
    const corsHeaders = buildCorsHeaders(request, env.ALLOWED_ORIGIN);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response("Method Not Allowed", {
        status: 405,
        headers: corsHeaders,
      });
    }

    // Fail closed if MEDIA_SIGNING_SECRET is missing or weak
    const signingSecret = env.MEDIA_SIGNING_SECRET?.trim() ?? "";
    if (signingSecret.length < MIN_SIGNING_SECRET_LENGTH) {
      return new Response("Media gatekeeper misconfigured", {
        status: 500,
        headers: {
          "Cache-Control": "no-store",
        },
      });
    }

    const url = new URL(request.url);
    const rawPathname = url.pathname;

    // Reject encoded traversal (`%2e`), backslashes, `..`, or unexpected characters
    if (
      rawPathname.includes("%") ||
      rawPathname.includes("..") ||
      rawPathname.includes("\\") ||
      !SAFE_MEDIA_PATH_REGEX.test(rawPathname)
    ) {
      return new Response("Invalid media path", {
        status: 400,
        headers: corsHeaders,
      });
    }

    const key = rawPathname.replace(/^\/+/, "");
    if (!key) {
      return new Response("Invalid media path", {
        status: 400,
        headers: corsHeaders,
      });
    }

    const lecturePrefix = getLecturePrefix(rawPathname);
    const isHead = request.method === "HEAD";

    // 1. HLS Playlist (.m3u8):
    //    - Master/initial playlist validates `?token=&exp=` and issues the scoped `video_session` cookie.
    //    - Child ABR rendition playlists (`720p.m3u8`, `480p.m3u8`) in the same `lecturePrefix`
    //      authenticate via that scoped `video_session` cookie when `?token=` is absent.
    if (key.endsWith(".m3u8")) {
      const token = url.searchParams.get("token") || "";
      const expStr = url.searchParams.get("exp") || "";
      const hasSignedQuery = token.length > 0 || expStr.length > 0;

      let isAuthorizedPlaylist = false;
      let shouldSetSessionCookie = false;

      if (hasSignedQuery) {
        const exp = Number(expStr);
        if (
          token &&
          Number.isFinite(exp) &&
          Math.floor(Date.now() / 1000) <= exp
        ) {
          const expectedToken = await signHmacHex(
            signingSecret,
            `${lecturePrefix}:${expStr}`
          );
          if (constantTimeEqual(token, expectedToken)) {
            isAuthorizedPlaylist = true;
            shouldSetSessionCookie = true;
          }
        }
      } else {
        const cookieValue = parseCookie(
          request.headers.get("Cookie"),
          "video_session"
        );
        isAuthorizedPlaylist = await verifySessionCookie(
          cookieValue,
          lecturePrefix,
          signingSecret
        );
      }

      if (!isAuthorizedPlaylist) {
        return new Response("Expired or missing stream token", {
          status: 403,
          headers: corsHeaders,
        });
      }

      const object = await env.MEDIA_BUCKET.get(key);
      if (!object || !object.body) {
        return new Response("Playlist not found", {
          status: 404,
          headers: corsHeaders,
        });
      }

      const headers = new Headers(corsHeaders);
      headers.set("Content-Type", "application/vnd.apple.mpegurl");
      headers.set("Cache-Control", "private, no-store, no-cache, must-revalidate");
      headers.set("X-Content-Type-Options", "nosniff");

      if (shouldSetSessionCookie) {
        // Issue a 3-hour scoped HttpOnly cookie for child playlists & segments in this lecture folder
        const cookieExp = String(Math.floor(Date.now() / 1000) + 10800);
        const cookieSig = await signHmacHex(
          signingSecret,
          `cookie:${lecturePrefix}:${cookieExp}`
        );
        headers.append(
          "Set-Cookie",
          `video_session=${cookieExp}.${cookieSig}; HttpOnly; Secure; SameSite=None; Path=${lecturePrefix}; Max-Age=10800`
        );
      }

      if (isHead) {
        await object.body.cancel().catch(() => {});
        return new Response(null, { status: 200, headers });
      }

      return new Response(object.body, { status: 200, headers });
    }

    // 2. HLS Video Segments (.ts / .m4s / .mp4) & AES Keys (.key):
    //    ALWAYS verify the scoped HttpOnly `video_session` cookie BEFORE reading Edge Cache!
    const isMediaSegment =
      key.endsWith(".ts") || key.endsWith(".m4s") || key.endsWith(".mp4");
    const isDecryptionKey = key.endsWith(".key");

    if (isMediaSegment || isDecryptionKey) {
      const cookieValue = parseCookie(
        request.headers.get("Cookie"),
        "video_session"
      );
      const isValidCookie = await verifySessionCookie(
        cookieValue,
        lecturePrefix,
        signingSecret
      );
      if (!isValidCookie) {
        return new Response("Unauthorized segment request", {
          status: 403,
          headers: corsHeaders,
        });
      }

      const contentType = key.endsWith(".ts")
        ? "video/mp2t"
        : key.endsWith(".m4s")
          ? "video/iso.segment"
          : key.endsWith(".mp4")
            ? "video/mp4"
            : "application/octet-stream";

      const clientHeaders = new Headers(corsHeaders);
      clientHeaders.set("Content-Type", contentType);
      // NEVER expose public Cache-Control to browsers or intermediate proxies
      clientHeaders.set(
        "Cache-Control",
        "private, no-store, no-cache, must-revalidate"
      );
      clientHeaders.set("X-Content-Type-Options", "nosniff");

      // NEVER cache decryption keys (`.key`) in Cloudflare Edge Cache
      const edgeCache = !isDecryptionKey
        ? (
            globalThis as unknown as {
              caches?: { default?: Cache };
            }
          ).caches?.default
        : undefined;
      const cacheKey = new Request(
        `https://r2-cache.qoncepto.internal/media${rawPathname}`,
        { method: "GET" }
      );

      if (edgeCache && !isHead) {
        const cached = await edgeCache.match(cacheKey);
        if (cached && cached.body) {
          const cachedLen = cached.headers.get("Content-Length");
          if (cachedLen) {
            clientHeaders.set("Content-Length", cachedLen);
          }
          return new Response(cached.body, {
            status: 200,
            headers: clientHeaders,
          });
        }
      }

      const object = await env.MEDIA_BUCKET.get(key);
      if (!object || !object.body) {
        return new Response("Segment not found", {
          status: 404,
          headers: corsHeaders,
        });
      }

      if (typeof object.size === "number") {
        clientHeaders.set("Content-Length", String(object.size));
      }

      if (isHead) {
        await object.body.cancel().catch(() => {});
        return new Response(null, { status: 200, headers: clientHeaders });
      }

      if (edgeCache) {
        const [clientBody, cacheBody] = object.body.tee();
        // Store a clean, CORS-free, cookie-free Response inside the private internal Edge Cache
        const cacheHeaders = new Headers();
        cacheHeaders.set("Content-Type", contentType);
        cacheHeaders.set(
          "Cache-Control",
          `public, max-age=${SEGMENT_CACHE_TTL_SECONDS}, immutable`
        );
        if (typeof object.size === "number") {
          cacheHeaders.set("Content-Length", String(object.size));
        }

        ctx.waitUntil(
          edgeCache
            .put(
              cacheKey,
              new Response(cacheBody, { status: 200, headers: cacheHeaders })
            )
            .catch(() => {})
        );
        return new Response(clientBody, { status: 200, headers: clientHeaders });
      }

      return new Response(object.body, { status: 200, headers: clientHeaders });
    }

    return new Response("Unsupported media resource", {
      status: 403,
      headers: corsHeaders,
    });
  },
};

export default worker;
