import { NextResponse, type NextRequest } from "next/server";
import { authorizeStudentTopicAccess } from "@/lib/dal/content-access";
import { verifyAndConsumeDrmTicket } from "@/lib/notes/drm-ticket";
import {
  isHlsManifestPath,
  isSafeHlsSegmentName,
  parseHlsPlaylistDurationSeconds,
  resolveHlsSegmentPath,
  rewriteHlsManifestSegments,
} from "@/lib/notes/hls-manifest";
import {
  buildCanonicalR2VideoPath,
  fetchPrivateStudyStream,
  validateTopicVideoStoragePath,
} from "@/lib/notes/r2-storage";
import { syncTopicVideoDuration } from "@/lib/notes/video-duration";
import { constantTimeEqual, sha256Hex } from "@/lib/security/crypto-edge";
import { DEVICE_COOKIE_NAME } from "@/lib/security/device-session";
import { runBackgroundTask } from "@/lib/security/runtime-bg";

type CachedVideoSession = {
  userId: string;
  deviceBindingHash: string;
  topicId: string;
  videoBucket: string;
  videoPath: string;
  expiresAtMs: number;
};

const SEGMENT_SESSION_TTL_MS = 10 * 60 * 1000;
const MAX_SEGMENT_SESSIONS = 500;
const globalForVideoSessions = globalThis as unknown as {
  __QONCEPTO_VIDEO_SESSIONS__?: Map<string, CachedVideoSession>;
};
const VERIFIED_SEGMENT_SESSIONS =
  globalForVideoSessions.__QONCEPTO_VIDEO_SESSIONS__ ??
  (globalForVideoSessions.__QONCEPTO_VIDEO_SESSIONS__ = new Map());

/**
 * Strictly non-shareable and non-downloadable Video Lecture Stream Gatekeeper.
 * Blocks direct browser address-bar access, external download managers, and shared links.
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ topicId: string }> }
) {
  const { topicId } = await context.params;
  const ticket = request.nextUrl.searchParams.get("ticket");
  const segmentParam = request.nextUrl.searchParams.get("segment");

  // 1. Block direct browser navigation or copy-pasted URLs (only allow <video> element or fetch player)
  const secFetchDest = request.headers.get("sec-fetch-dest");
  const secFetchMode = request.headers.get("sec-fetch-mode");
  const customPlayerHeader = request.headers.get("x-qoncepto-player");

  if (
    secFetchMode === "navigate" ||
    (secFetchDest &&
      secFetchDest !== "video" &&
      secFetchDest !== "empty" &&
      customPlayerHeader !== "1")
  ) {
    return NextResponse.json(
      {
        error:
          "Direct video URL access and downloading are strictly blocked by Qoncepto DRM.",
      },
      { status: 403 }
    );
  }

  let authorizedTopicId = topicId;
  let videoPath = "";
  let videoBucket = "videos-bucket";
  let usedFastPath = false;

  // Fast-path for already-authorized HLS segments: skip repeated Supabase lookups
  // while keeping strict HttpOnly device-cookie + HMAC ticket verification (<1 ms).
  if (
    segmentParam !== null &&
    !segmentParam.toLowerCase().endsWith(".m3u8") &&
    ticket
  ) {
    const cached = VERIFIED_SEGMENT_SESSIONS.get(`${topicId}:${ticket}`);
    if (cached && cached.expiresAtMs > Date.now()) {
      const rawDeviceCookie = request.cookies
        .get(DEVICE_COOKIE_NAME)
        ?.value?.trim();
      if (rawDeviceCookie && rawDeviceCookie.length >= 16) {
        const cookieHash = (await sha256Hex(rawDeviceCookie)).toLowerCase();
        if (
          constantTimeEqual(
            cookieHash,
            cached.deviceBindingHash.toLowerCase()
          ) &&
          verifyAndConsumeDrmTicket({
            ticket,
            expectedUserId: cached.userId,
            expectedDeviceToken: cached.deviceBindingHash,
            expectedTopicId: cached.topicId,
            expectedIntent: "video",
            consumeNonce: false,
          }).valid
        ) {
          authorizedTopicId = cached.topicId;
          videoPath = cached.videoPath;
          videoBucket = cached.videoBucket;
          usedFastPath = true;
        }
      }
    }
  }

  if (!usedFastPath) {
    // 2. Zero-Trust authorization: verified student, single-device lock, curriculum membership
    const auth = await authorizeStudentTopicAccess({
      topicId,
      intent: "video",
    });
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    // 3. Verify device-bound HMAC ticket (tied to tamper-proof `deviceBindingHash`)
    const verification = verifyAndConsumeDrmTicket({
      ticket,
      expectedUserId: auth.user.id,
      expectedDeviceToken: auth.user.deviceBindingHash,
      expectedTopicId: auth.topic.id,
      expectedIntent: "video",
      consumeNonce: false, // Allow range/segment requests during active VOD session on the same device
    });

    if (!verification.valid) {
      return NextResponse.json(
        { error: verification.reason || "Invalid video ticket." },
        { status: 403 }
      );
    }

    const rawVideoPath =
      auth.topic.video_storage_path ||
      buildCanonicalR2VideoPath({
        universityShortName: auth.universityShortName,
        subjectCode: auth.subject.code || "subject",
        unitNumber: auth.unit.unit_number ?? 1,
        unitTitle: auth.unit.title || "module",
        topicNumber: auth.topic.topic_number || "1.1",
        topicTitle: auth.topic.title || "lecture",
      });

    // Final defense-in-depth gate: guarantee the resolved R2 key strictly lives inside
    // this subject's own `subject_code` directory (and chapter unit folder when present).
    const pathCheck = validateTopicVideoStoragePath({
      storagePath: rawVideoPath,
      subjectCode: auth.subject.code,
      unitNumber: auth.unit.unit_number,
    });
    if (!pathCheck.valid || !pathCheck.normalizedPath) {
      return NextResponse.json(
        {
          error:
            pathCheck.reason ||
            "Access denied: Video storage path does not belong to this subject.",
        },
        { status: 403 }
      );
    }

    authorizedTopicId = auth.topic.id;
    videoPath = pathCheck.normalizedPath;
    videoBucket = auth.topic.video_storage_bucket || "videos-bucket";

    if (ticket && isHlsManifestPath(videoPath)) {
      const nowMs = Date.now();
      if (VERIFIED_SEGMENT_SESSIONS.size >= MAX_SEGMENT_SESSIONS) {
        for (const [k, entry] of VERIFIED_SEGMENT_SESSIONS.entries()) {
          if (entry.expiresAtMs <= nowMs) {
            VERIFIED_SEGMENT_SESSIONS.delete(k);
          }
        }
      }
      VERIFIED_SEGMENT_SESSIONS.set(`${topicId}:${ticket}`, {
        userId: auth.user.id,
        deviceBindingHash: auth.user.deviceBindingHash,
        topicId: auth.topic.id,
        videoBucket,
        videoPath,
        expiresAtMs: nowMs + SEGMENT_SESSION_TTL_MS,
      });
    }
  }

  // 4. Adaptive HLS delivery (.m3u8 master/media manifests & .ts/.m4s/.mp4/.key segments)
  if (isHlsManifestPath(videoPath)) {
    if (segmentParam !== null) {
      if (!isSafeHlsSegmentName(segmentParam)) {
        return NextResponse.json(
          { error: "Invalid HLS segment." },
          { status: 400 }
        );
      }

      const segmentPath = resolveHlsSegmentPath(videoPath, segmentParam);

      // Child ABR rendition playlist (e.g. `720p.m3u8` / `480p.m3u8` referenced by `master.m3u8`)
      if (segmentParam.toLowerCase().endsWith(".m3u8")) {
        const childStream = await fetchPrivateStudyStream(
          videoBucket,
          segmentPath
        );
        if (!childStream) {
          return NextResponse.json(
            { error: "Requested HLS rendition playlist was not found." },
            { status: 404 }
          );
        }

        const rawChildManifest = await new Response(childStream.body).text();
        try {
          await syncTopicVideoDuration(
            authorizedTopicId,
            parseHlsPlaylistDurationSeconds(rawChildManifest)
          );
        } catch {
          // Never block playback on telemetry bookkeeping.
        }

        const rewrittenChild = rewriteHlsManifestSegments(
          rawChildManifest,
          authorizedTopicId,
          ticket || ""
        );

        return new NextResponse(rewrittenChild, {
          status: 200,
          headers: {
            "Content-Type": "application/vnd.apple.mpegurl",
            "Cache-Control": "private, no-store, no-cache, must-revalidate",
            "X-Content-Type-Options": "nosniff",
          },
        });
      }

      const isDecryptionKey = segmentParam.toLowerCase().endsWith(".key");
      const segmentContentType = segmentParam.endsWith(".ts")
        ? "video/mp2t"
        : segmentParam.endsWith(".m4s")
          ? "video/iso.segment"
          : segmentParam.endsWith(".mp4")
            ? "video/mp4"
            : "application/octet-stream";

      const segmentHeaders: Record<string, string> = {
        "Content-Type": segmentContentType,
        "Cache-Control": "private, no-store, no-cache, must-revalidate",
        "X-Content-Type-Options": "nosniff",
      };

      // NEVER cache decryption keys (`.key`) in Cloudflare Edge Cache
      const edgeCache = !isDecryptionKey
        ? (globalThis as unknown as { caches?: { default?: Cache } }).caches
            ?.default
        : undefined;
      const cacheKey = new Request(
        `${request.nextUrl.origin}/__r2_cache/hls/${encodeURIComponent(videoBucket)}/${encodeURIComponent(segmentPath)}`,
        { method: "GET" }
      );

      if (edgeCache) {
        const cachedSegment = await edgeCache
          .match(cacheKey)
          .catch(() => undefined);
        if (cachedSegment && cachedSegment.body) {
          const cachedLen = cachedSegment.headers.get("content-length");
          if (cachedLen) {
            segmentHeaders["Content-Length"] = cachedLen;
          }
          segmentHeaders["X-Qoncepto-Cache"] = "HIT";
          return new NextResponse(cachedSegment.body, {
            status: 200,
            headers: segmentHeaders,
          });
        }
      }

      const segmentStream = await fetchPrivateStudyStream(
        videoBucket,
        segmentPath
      );

      if (!segmentStream) {
        return NextResponse.json(
          { error: "Requested video segment was not found." },
          { status: 404 }
        );
      }

      if (segmentStream.contentLength) {
        segmentHeaders["Content-Length"] = segmentStream.contentLength;
      }

      if (edgeCache && segmentStream.status === 200) {
        const bytes = new Uint8Array(
          await new Response(segmentStream.body).arrayBuffer()
        );
        const byteLen = String(bytes.byteLength);
        segmentHeaders["Content-Length"] = byteLen;

        const cacheHeaders: Record<string, string> = {
          "Content-Type": segmentContentType,
          "Cache-Control": "public, max-age=2592000, immutable",
          "Content-Length": byteLen,
        };
        runBackgroundTask(
          edgeCache
            .put(
              cacheKey,
              new Response(bytes.slice(), { status: 200, headers: cacheHeaders })
            )
            .catch(() => {})
        );

        segmentHeaders["X-Qoncepto-Cache"] = "MISS";
        return new NextResponse(bytes, {
          status: 200,
          headers: segmentHeaders,
        });
      }

      segmentHeaders["X-Qoncepto-Cache"] = isDecryptionKey ? "BYPASS" : "MISS";
      return new NextResponse(segmentStream.body, {
        status: 200,
        headers: segmentHeaders,
      });
    }

    const manifestStream = await fetchPrivateStudyStream(videoBucket, videoPath);

    if (!manifestStream) {
      return NextResponse.json(
        { error: "No HLS playlist uploaded for this topic yet." },
        { status: 404 }
      );
    }

    const rawManifest = await new Response(manifestStream.body).text();

    // Record the authoritative lecture length (from the R2 playlist) for the
    // watch-hour heartbeat cap. Edge-cache marker makes this a no-op on repeat loads.
    try {
      await syncTopicVideoDuration(
        authorizedTopicId,
        parseHlsPlaylistDurationSeconds(rawManifest)
      );
    } catch {
      // Never block playback on telemetry bookkeeping.
    }

    const rewrittenManifest = rewriteHlsManifestSegments(
      rawManifest,
      authorizedTopicId,
      ticket || ""
    );

    return new NextResponse(rewrittenManifest, {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.apple.mpegurl",
        "Cache-Control": "private, no-store, no-cache, must-revalidate",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  // 5. Standard MP4 Range / 206 Partial Content streaming
  const rangeHeader = request.headers.get("range");
  const videoStream = await fetchPrivateStudyStream(
    videoBucket,
    videoPath,
    rangeHeader
  );

  if (!videoStream) {
    return NextResponse.json(
      { error: "No video lecture uploaded for this topic yet." },
      { status: 404 }
    );
  }

  const headers: Record<string, string> = {
    "Content-Type": videoStream.contentType || "video/mp4",
    "Content-Disposition": "inline",
    "Accept-Ranges": videoStream.acceptRanges || "bytes",
    "Cache-Control": "private, no-store, no-cache, must-revalidate",
    "X-Content-Type-Options": "nosniff",
  };
  if (videoStream.contentLength) {
    headers["Content-Length"] = videoStream.contentLength;
  }
  if (videoStream.contentRange) {
    headers["Content-Range"] = videoStream.contentRange;
  }
  if (videoStream.etag) {
    headers["ETag"] = videoStream.etag;
  }

  return new NextResponse(videoStream.body, {
    status: videoStream.status === 206 ? 206 : 200,
    headers,
  });
}
