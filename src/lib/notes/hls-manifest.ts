import crypto from "node:crypto";

const SAFE_HLS_SEGMENT_REGEX = /^[a-zA-Z0-9._-]+\.(ts|m4s|mp4|m3u8|key)$/;
const MIN_GATEKEEPER_SECRET_LENGTH = 32;

export function isHlsManifestPath(path: string | null | undefined): boolean {
  return Boolean(path && path.trim().toLowerCase().endsWith(".m3u8"));
}

export function isSafeHlsSegmentName(
  segment: string | null | undefined
): boolean {
  if (!segment) return false;
  return SAFE_HLS_SEGMENT_REGEX.test(segment) && !segment.includes("..");
}

/**
 * Resolves the sibling path of an HLS segment inside the same lecture folder as its `.m3u8` manifest.
 */
export function resolveHlsSegmentPath(
  manifestPath: string,
  segmentName: string
): string {
  const cleanManifest = manifestPath.replace(/^\/+/, "");
  const slashIdx = cleanManifest.lastIndexOf("/");
  const folder = slashIdx >= 0 ? cleanManifest.slice(0, slashIdx + 1) : "";
  return `${folder}${segmentName}`;
}

function buildProxiedSegmentUrl(
  encodedTopic: string,
  encodedTicket: string,
  cleanName: string
): string {
  return `/api/notes/video/${encodedTopic}?intent=video&ticket=${encodedTicket}&segment=${encodeURIComponent(cleanName)}`;
}

/**
 * Rewrites relative `.ts` / `.m4s` / `.mp4` / `.key` segment references in a `.m3u8` playlist
 * (including `URI="..."` attributes inside `#EXT-X-KEY` and `#EXT-X-MAP` tags)
 * so every chunk and decryption key routes through Qoncepto's DRM-authenticated video endpoint.
 */
export function rewriteHlsManifestSegments(
  manifestText: string,
  topicId: string,
  ticket: string
): string {
  const encodedTopic = encodeURIComponent(topicId);
  const encodedTicket = encodeURIComponent(ticket);

  return manifestText
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) {
        return line;
      }

      if (trimmed.startsWith("#")) {
        // Rewrite URI="..." inside #EXT-X-KEY and #EXT-X-MAP lines
        if (
          trimmed.startsWith("#EXT-X-KEY:") ||
          trimmed.startsWith("#EXT-X-MAP:")
        ) {
          return line.replace(/URI="([^"]+)"/i, (fullMatch, rawUri: string) => {
            const cleanName = rawUri.split("?")[0].split("/").pop() || "";
            if (!isSafeHlsSegmentName(cleanName)) {
              return fullMatch;
            }
            return `URI="${buildProxiedSegmentUrl(encodedTopic, encodedTicket, cleanName)}"`;
          });
        }
        return line;
      }

      const cleanName = trimmed.split("?")[0].split("/").pop() || "";
      if (!isSafeHlsSegmentName(cleanName)) {
        return line;
      }
      return buildProxiedSegmentUrl(encodedTopic, encodedTicket, cleanName);
    })
    .join("\n");
}

/** Upper bound for a single lecture (12 h) — anything longer is treated as a corrupt playlist. */
const MAX_LECTURE_DURATION_SECONDS = 12 * 60 * 60;

/**
 * Computes the authoritative lecture length from an HLS media playlist stored in R2
 * by summing every `#EXTINF:<seconds>,` segment duration.
 *
 * Returns `null` for master playlists (`#EXT-X-STREAM-INF`), live/event playlists
 * without `#EXT-X-ENDLIST`, or playlists with no valid segment durations.
 */
export function parseHlsPlaylistDurationSeconds(
  manifestText: string | null | undefined
): number | null {
  if (!manifestText || !manifestText.includes("#EXTM3U")) return null;
  if (manifestText.includes("#EXT-X-STREAM-INF")) return null;
  if (!manifestText.includes("#EXT-X-ENDLIST")) return null;

  let total = 0;
  let segments = 0;

  for (const rawLine of manifestText.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line.startsWith("#EXTINF:")) continue;

    const value = Number.parseFloat(line.slice("#EXTINF:".length).split(",")[0]);
    if (!Number.isFinite(value) || value < 0) return null;

    total += value;
    segments += 1;
  }

  if (segments === 0) return null;

  const rounded = Math.round(total);
  if (rounded <= 0 || rounded > MAX_LECTURE_DURATION_SECONDS) return null;
  return rounded;
}

export function hashGatekeeperUserAgent(userAgent?: string | null): string {
  const normalized = (userAgent ?? "").trim().slice(0, 512);
  return crypto.createHash("sha256").update(normalized, "utf8").digest("hex");
}

/**
 * Signs an HMAC-SHA256 token compatible with `workers/media-gatekeeper`
 * bound to a specific lecture directory prefix, expiration timestamp, single-use nonce,
 * and browser User-Agent hash. Fails closed if `secret` is missing or < 32 chars.
 */
export function signMediaGatekeeperUrl(params: {
  baseUrl: string;
  storagePath: string;
  ttlSeconds?: number;
  secret: string;
  userAgent?: string | null;
  nonce?: string;
}): string {
  const trimmedSecret = params.secret?.trim() ?? "";
  if (trimmedSecret.length < MIN_GATEKEEPER_SECRET_LENGTH) {
    throw new Error(
      "MEDIA_SIGNING_SECRET must be at least 32 characters to sign gatekeeper URLs."
    );
  }

  const cleanBase = params.baseUrl.replace(/\/+$/, "");
  const cleanPath = params.storagePath.replace(/^\/+/, "");
  const pathname = `/${cleanPath}`;
  const slashIdx = pathname.lastIndexOf("/");
  const lecturePrefix = slashIdx > 0 ? pathname.slice(0, slashIdx + 1) : "/";

  const exp = String(Math.floor(Date.now() / 1000) + (params.ttlSeconds ?? 20));
  const nonce = params.nonce || crypto.randomBytes(8).toString("hex");
  const uaHash = hashGatekeeperUserAgent(params.userAgent);
  const token = crypto
    .createHmac("sha256", trimmedSecret)
    .update(`${lecturePrefix}:${exp}:${nonce}:${uaHash}`, "utf8")
    .digest("hex");

  return `${cleanBase}${pathname}?token=${token}&exp=${exp}&n=${nonce}`;
}
