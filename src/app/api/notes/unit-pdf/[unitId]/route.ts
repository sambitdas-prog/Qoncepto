import { NextResponse, type NextRequest } from "next/server";
import { authorizeStudentUnitAccess } from "@/lib/dal/content-access";
import {
  deriveTicketAesKeyHex,
  encryptPdfPayload,
  verifyAndConsumeDrmTicket,
} from "@/lib/notes/drm-ticket";
import {
  buildCanonicalR2UnitNotePath,
  fetchPrivateStudyStream,
} from "@/lib/notes/r2-storage";
import { escapeHtml } from "@/lib/security/crypto-edge";
import { runBackgroundTask } from "@/lib/security/runtime-bg";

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

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ unitId: string }> }
) {
  const { unitId } = await context.params;
  const { searchParams } = request.nextUrl;
  const rawIntent = searchParams.get("intent");
  const ticket = searchParams.get("ticket");

  // 1. Permanently block all download attempts at the API boundary
  if (rawIntent && rawIntent !== "unit_view") {
    return buildBlockedHtmlResponse(
      "Downloading study notes is disabled on Qoncepto. Notes can only be read inside the secured in-app reader.",
      403
    );
  }

  // 2. Block direct browser navigation or copy-pasted links (must originate from PDF.js viewer fetch)
  const viewerHeader = request.headers.get("x-qoncepto-viewer");
  const secFetchMode = request.headers.get("sec-fetch-mode");
  if (viewerHeader !== "1" || secFetchMode === "navigate") {
    return buildBlockedHtmlResponse(
      "This protected study document URL cannot be copy-pasted, downloaded, or opened outside the Qoncepto Notes Reader.",
      403
    );
  }

  // 3. Zero-Trust authorization: verified student, single-device lock, Free Notes Library scope
  const auth = await authorizeStudentUnitAccess({
    unitId,
    accessMode: "free_library",
  });
  if (!auth.ok) {
    return buildBlockedHtmlResponse(auth.error, auth.status);
  }

  // 4. Verify & burn the one-time HMAC-SHA256 DRM ticket bound to `deviceBindingHash`
  const verification = verifyAndConsumeDrmTicket({
    ticket,
    expectedUserId: auth.user.id,
    expectedDeviceToken: auth.user.deviceBindingHash,
    expectedTopicId: auth.unit.id,
    expectedIntent: "unit_view",
    consumeNonce: true,
  });

  if (!verification.valid) {
    return buildBlockedHtmlResponse(
      verification.reason ||
        "This one-time secure link has expired or was already used.",
      403
    );
  }

  // 5. Resolve R2 unit PDF path (explicit column value or canonical unit fallback)
  const canonicalUnitPath = buildCanonicalR2UnitNotePath({
    universityShortName: auth.universityShortName,
    subjectCode: auth.subject.code || "subject",
    unitNumber: auth.unit.unit_number ?? 1,
    unitTitle: auth.unit.title || "module",
  });

  const storageBucket = auth.unit.pdf_storage_bucket || "notes-bucket";
  const storagePath = auth.unit.pdf_storage_path || canonicalUnitPath;
  const cacheVersion = auth.unit.updated_at
    ? encodeURIComponent(auth.unit.updated_at)
    : "v1";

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
    `${request.nextUrl.origin}/__r2_cache/unit-pdf/${encodeURIComponent(storageBucket)}/${cacheVersion}/${cleanCachePath}`,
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
      "No study PDF has been uploaded for this chapter yet.",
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
