import { NextResponse, type NextRequest } from "next/server";
import {
  authorizeStudentPyqAccess,
  authorizeStudentTopicAccess,
  authorizeStudentUnitAccess,
} from "@/lib/dal/content-access";
import {
  deriveTicketAesKeyHex,
  encryptPdfPayload,
  verifyAndConsumeDrmTicket,
} from "@/lib/notes/drm-ticket";
import { fetchPrivateStudyStream } from "@/lib/notes/r2-storage";
import { escapeHtml } from "@/lib/security/crypto-edge";
import { runBackgroundTask } from "@/lib/security/runtime-bg";

type ProtectedIntent = "short_notes_view" | "ppt_view" | "pyq_view";

function isProtectedIntent(value: string | null): value is ProtectedIntent {
  return (
    value === "short_notes_view" ||
    value === "ppt_view" ||
    value === "pyq_view"
  );
}

function buildBlockedHtmlResponse(message: string, status = 403) {
  const safeMessage = escapeHtml(message);
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Access Blocked · Qoncepto Security</title>
  <style>
    body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #0f172a; color: #f8fafc; display: flex; align-items: center; justify-content: center; min-height: 100vh; padding: 24px; }
    .card { max-width: 460px; background: #1e293b; border: 1px solid #334155; border-radius: 20px; padding: 32px; text-align: center; box-shadow: 0 20px 50px rgba(0,0,0,0.4); }
    .badge { display: inline-block; background: rgba(244,63,94,0.15); color: #fb7185; border: 1px solid rgba(244,63,94,0.3); font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; padding: 6px 12px; border-radius: 999px; margin-bottom: 16px; }
    h1 { font-size: 20px; margin: 0 0 10px; color: #ffffff; }
    p { font-size: 14px; line-height: 1.6; color: #94a3b8; margin: 0; }
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">Qoncepto DRM Protection</div>
    <h1>Direct Access Blocked</h1>
    <p>${safeMessage}</p>
  </div>
</body>
</html>`;

  return new NextResponse(html, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "private, no-store, no-cache, must-revalidate",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

/**
 * Unified Zero-Trust encrypted PDF delivery endpoint for:
 * - Short Notes (`intent=short_notes_view`, `short-notes-bucket`)
 * - Teacher PPTs (`intent=ppt_view`, `teacher-ppt-bucket`)
 * - PYQs (`intent=pyq_view`, `pyq-bucket`)
 *
 * Enforces identical DRM invariants as `/api/notes/unit-pdf/[unitId]`:
 * viewer header + Sec-Fetch guard, single-device lock, curriculum check,
 * single-use HMAC ticket burn, Cloudflare Edge Cache HIT/MISS, and AES-256-GCM encryption.
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ resourceId: string }> }
) {
  const { resourceId } = await context.params;
  const { searchParams } = request.nextUrl;
  const rawIntent = searchParams.get("intent");
  const ticket = searchParams.get("ticket");

  if (!isProtectedIntent(rawIntent)) {
    return buildBlockedHtmlResponse(
      "Downloading study documents is disabled on Qoncepto. Documents can only be read inside the secured in-app reader.",
      403
    );
  }

  const viewerHeader = request.headers.get("x-qoncepto-viewer");
  const secFetchMode = request.headers.get("sec-fetch-mode");
  if (viewerHeader !== "1" || secFetchMode === "navigate") {
    return buildBlockedHtmlResponse(
      "This protected document URL cannot be copy-pasted, downloaded, or opened outside the Qoncepto Reader.",
      403
    );
  }

  let userId: string;
  let deviceBindingHash: string;
  let verifiedId: string;
  let storageBucket: string;
  let storagePath: string;
  let updatedAt: string | null;

  if (rawIntent === "short_notes_view") {
    const auth = await authorizeStudentUnitAccess({
      unitId: resourceId,
      accessMode: "paid_entitlement",
    });
    if (!auth.ok) return buildBlockedHtmlResponse(auth.error, auth.status);
    const path = auth.unit.short_notes_storage_path?.trim();
    if (!path) {
      return buildBlockedHtmlResponse(
        "No short notes PDF has been uploaded for this chapter yet.",
        404
      );
    }
    userId = auth.user.id;
    deviceBindingHash = auth.user.deviceBindingHash;
    verifiedId = auth.unit.id;
    storageBucket = auth.unit.short_notes_storage_bucket || "short-notes-bucket";
    storagePath = path;
    updatedAt = auth.unit.updated_at;
  } else if (rawIntent === "ppt_view") {
    const auth = await authorizeStudentTopicAccess({
      topicId: resourceId,
      intent: "ppt_view",
    });
    if (!auth.ok) return buildBlockedHtmlResponse(auth.error, auth.status);
    const path = auth.topic.ppt_storage_path?.trim();
    if (!path) {
      return buildBlockedHtmlResponse(
        "No Teacher PPT has been uploaded for this lecture yet.",
        404
      );
    }
    userId = auth.user.id;
    deviceBindingHash = auth.user.deviceBindingHash;
    verifiedId = auth.topic.id;
    storageBucket = auth.topic.ppt_storage_bucket || "teacher-ppt-bucket";
    storagePath = path;
    updatedAt = auth.topic.updated_at;
  } else {
    const auth = await authorizeStudentPyqAccess({ pyqId: resourceId });
    if (!auth.ok) return buildBlockedHtmlResponse(auth.error, auth.status);
    userId = auth.user.id;
    deviceBindingHash = auth.user.deviceBindingHash;
    verifiedId = auth.pyq.id;
    storageBucket = auth.pyq.storage_bucket || "pyq-bucket";
    storagePath = auth.pyq.storage_path;
    updatedAt = auth.pyq.updated_at;
  }

  const verification = verifyAndConsumeDrmTicket({
    ticket,
    expectedUserId: userId,
    expectedDeviceToken: deviceBindingHash,
    expectedTopicId: verifiedId,
    expectedIntent: rawIntent,
    consumeNonce: true,
  });

  if (!verification.valid) {
    return buildBlockedHtmlResponse(
      verification.reason ||
        "This one-time secure link has expired or was already used.",
      403
    );
  }

  const cacheVersion = updatedAt ? encodeURIComponent(updatedAt) : "v1";
  const aesKeyHex = deriveTicketAesKeyHex(ticket!);

  const responseHeaders: Record<string, string> = {
    "Content-Type": "application/octet-stream",
    "X-Qoncepto-Enc": "aes-256-gcm",
    "Cache-Control": "private, no-store, no-cache, must-revalidate, max-age=0",
    Pragma: "no-cache",
    Expires: "0",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "SAMEORIGIN",
    "X-Robots-Tag": "noindex, noarchive",
  };

  const edgeCache = (
    globalThis as unknown as { caches?: { default?: Cache } }
  ).caches?.default;
  const cleanCachePath = storagePath.replace(/^\/+/, "");
  const cacheKey = new Request(
    `${request.nextUrl.origin}/__r2_cache/doc-pdf/${rawIntent}/${encodeURIComponent(storageBucket)}/${cacheVersion}/${cleanCachePath}`,
    { method: "GET" }
  );

  if (edgeCache) {
    const cachedResponse = await edgeCache.match(cacheKey).catch(() => undefined);
    if (cachedResponse && cachedResponse.body) {
      const rawBytes = new Uint8Array(await cachedResponse.arrayBuffer());
      const encrypted = encryptPdfPayload(rawBytes, aesKeyHex);
      responseHeaders["Content-Length"] = String(encrypted.byteLength);
      responseHeaders["X-Qoncepto-Cache"] = "HIT";
      return new NextResponse(new Uint8Array(encrypted), {
        status: 200,
        headers: responseHeaders,
      });
    }
  }

  const pdfStream = await fetchPrivateStudyStream(storageBucket, storagePath);
  if (!pdfStream) {
    return buildBlockedHtmlResponse(
      "This study document has not been uploaded to storage yet.",
      404
    );
  }

  const rawBytes = new Uint8Array(
    await new Response(pdfStream.body).arrayBuffer()
  );

  if (edgeCache && pdfStream.status === 200) {
    const cacheHeaders: Record<string, string> = {
      "Content-Type": "application/pdf",
      "Cache-Control": "public, max-age=2592000, immutable",
      "Content-Length": String(rawBytes.byteLength),
    };
    runBackgroundTask(
      edgeCache
        .put(
          cacheKey,
          new Response(rawBytes.slice(), { status: 200, headers: cacheHeaders })
        )
        .catch(() => {})
    );
  }

  const encrypted = encryptPdfPayload(rawBytes, aesKeyHex);
  responseHeaders["Content-Length"] = String(encrypted.byteLength);
  responseHeaders["X-Qoncepto-Cache"] = "MISS";

  return new NextResponse(new Uint8Array(encrypted), {
    status: 200,
    headers: responseHeaders,
  });
}
