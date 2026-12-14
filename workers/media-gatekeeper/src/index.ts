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
const USED_TOKEN_TTL_SECONDS = 60;
const MAX_CACHEABLE_SEGMENT_BYTES = 25 * 1024 * 1024; // 25 MB safety cap
const MIN_SIGNING_SECRET_LENGTH = 32;
const SAFE_MEDIA_PATH_REGEX = /^[a-zA-Z0-9/_.-]+$/;
const SAFE_NONCE_REGEX = /^[a-f0-9]{8,64}$/i;
const BLOCKED_CLI_UA_REGEX =
  /\b(lavf|ffmpeg|yt-dlp|youtube-dl|curl|wget|aria2|python-requests|python-urllib|httpie|libcurl|go-http-client)\b/i;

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

function getRequestOrigin(request: Request): string | null {
  const origin = request.headers.get("Origin")?.trim();
  if (origin) return origin;
  const referer = request.headers.get("Referer")?.trim();
  if (referer) {
    try {
      return new URL(referer).origin;
    } catch {
      return null;
    }
  }
  return null;
}

async function sha256Hex(message: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(message)
  );
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function normalizeUserAgent(ua: string | null): string {
  return (ua ?? "").trim().slice(0, 512);
}

async function verifySessionCookie(
  cookieValue: string | null,
  lecturePrefix: string,
  uaHash: string,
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
    `cookie:${lecturePrefix}:${expStr}:${uaHash}`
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

    // Block direct address-bar pasting, tab navigation, or iframe embedding of raw chunks/playlists
    const secFetchMode = request.headers.get("Sec-Fetch-Mode");
    const secFetchDest = request.headers.get("Sec-Fetch-Dest");
    if (
      secFetchMode === "navigate" ||
      secFetchDest === "document" ||
      secFetchDest === "iframe"
    ) {
      return new Response("Direct media access blocked", {
        status: 403,
        headers: {
          "Cache-Control": "no-store",
        },
      });
    }

    // Block CLI rippers / downloaders (FFmpeg Lavf, yt-dlp, curl, wget, etc.)
    const rawUserAgent = normalizeUserAgent(request.headers.get("User-Agent"));
    if (BLOCKED_CLI_UA_REGEX.test(rawUserAgent)) {
      return new Response("Automated media downloaders are blocked", {
        status: 403,
        headers: {
          "Cache-Control": "no-store",
        },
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

    // Enforce strict Origin/Referer allowlist (blocks hotlinking and headerless CLI tools)
    const allowedOrigins = parseAllowedOrigins(env.ALLOWED_ORIGIN);
    const requestOrigin = getRequestOrigin(request);
    if (!requestOrigin || !allowedOrigins.has(requestOrigin)) {
      return new Response("Forbidden origin", {
        status: 403,
        headers: {
          "Cache-Control": "no-store",
        },
      });
    }

    const uaHash = await sha256Hex(rawUserAgent);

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
    const cacheHost = url.hostname.startsWith("media.")
      ? url.hostname.slice("media.".length)
      : url.hostname;
    const cacheStorage = (
      globalThis as unknown as {
        caches?: {
          open?: (name: string) => Promise<Cache>;
          default?: Cache;
        };
      }
    ).caches;

    // 1. HLS Playlist (.m3u8):
    //    - Initial playlist validates `?token=&exp=&n=` bound to `uaHash`, burns the token
    //      immediately on first use, and issues the UA-bound HttpOnly `video_session` cookie.
    //    - Child ABR rendition playlists (`720p.m3u8`, `480p.m3u8`) or Safari's 2nd internal
    //      fetch authenticate via that scoped UA-bound `video_session` cookie.
    if (key.endsWith(".m3u8")) {
      const token = url.searchParams.get("token") || "";
      const expStr = url.searchParams.get("exp") || "";
      const nonce = url.searchParams.get("n") || "";
      const hasSignedQuery =
        token.length > 0 || expStr.length > 0 || nonce.length > 0;
      const cookieValue = parseCookie(
        request.headers.get("Cookie"),
        "video_session"
      );

      let isAuthorizedPlaylist = false;
      let shouldSetSessionCookie = false;

      if (hasSignedQuery) {
        const exp = Number(expStr);
        if (
          token &&
          SAFE_NONCE_REGEX.test(nonce) &&
          Number.isFinite(exp) &&
          Math.floor(Date.now() / 1000) <= exp
        ) {
          const expectedToken = await signHmacHex(
            signingSecret,
            `${lecturePrefix}:${expStr}:${nonce}:${uaHash}`
          );
          if (constantTimeEqual(token, expectedToken)) {
            const tokenCache = cacheStorage?.open
              ? await cacheStorage.open("qoncepto-used-tokens-v1")
              : cacheStorage?.default;
            const usedTokenKey = new Request(
              `${url.protocol}//${cacheHost}/__r2_cache/used-token/${encodeURIComponent(token)}`,
              { method: "GET" }
            );
            const alreadyUsed = tokenCache
              ? Boolean(await tokenCache.match(usedTokenKey).catch(() => undefined))
              : false;

            if (alreadyUsed) {
              // Token is already burned — allow ONLY if this same browser already holds
              // the valid UA-bound HttpOnly `video_session` cookie (e.g. Safari 2nd probe).
              isAuthorizedPlaylist = await verifySessionCookie(
                cookieValue,
                lecturePrefix,
                uaHash,
                signingSecret
              );
            } else {
              if (tokenCache) {
                await tokenCache
                  .put(
                    usedTokenKey,
                    new Response("1", {
                      status: 200,
                      headers: {
                        "Cache-Control": `public, max-age=${USED_TOKEN_TTL_SECONDS}`,
                      },
                    })
                  )
                  .catch(() => {});
              }
              isAuthorizedPlaylist = true;
              shouldSetSessionCookie = true;
            }
          }
        }
      } else {
        isAuthorizedPlaylist = await verifySessionCookie(
          cookieValue,
          lecturePrefix,
          uaHash,
          signingSecret
        );
      }

      if (!isAuthorizedPlaylist) {
        return new Response("Expired, reused, or invalid stream token", {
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
        // Issue a 3-hour scoped, UA-bound HttpOnly cookie for child playlists & segments
        const cookieExp = String(Math.floor(Date.now() / 1000) + 10800);
        const cookieSig = await signHmacHex(
          signingSecret,
          `cookie:${lecturePrefix}:${cookieExp}:${uaHash}`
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
    //    ALWAYS verify the scoped, UA-bound HttpOnly `video_session` cookie BEFORE reading Edge Cache!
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
        uaHash,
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

      // NEVER cache decryption keys (`.key`) in Cloudflare Edge Cache.
      // Use a private named cache (`caches.open`) so cached chunks stay 100% isolated
      // from public CDN cache and unaffected by the zone's `Bypass cache` rule on media.qoncepto.com.
      const edgeCache = !isDecryptionKey
        ? cacheStorage?.open
          ? await cacheStorage.open("qoncepto-media-v1")
          : cacheStorage?.default
        : undefined;
      const cacheKey = new Request(
        `${url.protocol}//${cacheHost}/__r2_cache/media${rawPathname}`,
        { method: "GET" }
      );

      if (edgeCache && !isHead) {
        const cached = await edgeCache.match(cacheKey);
        if (cached && cached.body) {
          const cachedLen = cached.headers.get("Content-Length");
          if (cachedLen) {
            clientHeaders.set("Content-Length", cachedLen);
          }
          clientHeaders.set("X-Qoncepto-Cache", "HIT");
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

      if (
        edgeCache &&
        (typeof object.size !== "number" ||
          object.size <= MAX_CACHEABLE_SEGMENT_BYTES)
      ) {
        // Buffer concrete bytes (same proven pattern as unit-pdf) instead of
        // `ReadableStream.tee()` so `caches.default.put()` always commits reliably.
        const bytes = new Uint8Array(await new Response(object.body).arrayBuffer());
        const byteLen = String(bytes.byteLength);
        clientHeaders.set("Content-Length", byteLen);

        const cacheHeaders = new Headers();
        cacheHeaders.set("Content-Type", contentType);
        cacheHeaders.set(
          "Cache-Control",
          `public, max-age=${SEGMENT_CACHE_TTL_SECONDS}, immutable`
        );
        cacheHeaders.set("Content-Length", byteLen);

        ctx.waitUntil(
          edgeCache
            .put(
              cacheKey,
              new Response(bytes.slice(), { status: 200, headers: cacheHeaders })
            )
            .catch((err) => {
              console.error("[media-gatekeeper] Edge cache put failed:", err);
            })
        );
        clientHeaders.set("X-Qoncepto-Cache", "MISS");
        return new Response(bytes, { status: 200, headers: clientHeaders });
      }

      clientHeaders.set("X-Qoncepto-Cache", isDecryptionKey ? "BYPASS" : "MISS");
      return new Response(object.body, { status: 200, headers: clientHeaders });
    }

    return new Response("Unsupported media resource", {
      status: 403,
      headers: corsHeaders,
    });
  },
};

export default worker;
