"use server";

import { headers } from "next/headers";
import {
  authorizeStudentPyqAccess,
  authorizeStudentTopicAccess,
  authorizeStudentUnitAccess,
} from "@/lib/dal/content-access";
import {
  createDrmStreamTicket,
  deriveTicketAesKeyHex,
  type DrmMediaIntent,
} from "@/lib/notes/drm-ticket";
import {
  isHlsManifestPath,
  signMediaGatekeeperUrl,
} from "@/lib/notes/hls-manifest";
import { validateTopicVideoStoragePath } from "@/lib/notes/r2-storage";
import { consumeSlidingWindowRateLimit } from "@/lib/security/action-rate-limit";

/**
 * Mints a short-lived, device-bound DRM ticket for authorizing a Topic Video stream.
 * (Study notes PDFs are authorized exclusively per Chapter/Unit via `issueUnitDrmTicket`.)
 */
export async function issueTopicDrmTicket(
  topicId: string,
  intent: DrmMediaIntent,
  scope?: {
    subjectId?: string;
    unitId?: string;
  }
): Promise<{
  ok: boolean;
  url?: string;
  ticket?: string;
  isHls?: boolean;
  error?: string;
}> {
  if (!topicId) {
    return { ok: false, error: "Invalid topic ID." };
  }

  if (intent !== "video") {
    return {
      ok: false,
      error: "Downloading study notes is permanently disabled on Qoncepto.",
    };
  }

  const auth = await authorizeStudentTopicAccess({
    topicId,
    intent,
    expectedSubjectId: scope?.subjectId,
    expectedUnitId: scope?.unitId,
  });
  if (!auth.ok) {
    return { ok: false, error: auth.error };
  }

  const videoPath = auth.topic.video_storage_path;
  if (videoPath) {
    const pathCheck = validateTopicVideoStoragePath({
      storagePath: videoPath,
      subjectCode: auth.subject.code,
      unitNumber: auth.unit.unit_number,
    });
    if (!pathCheck.valid) {
      return {
        ok: false,
        error:
          pathCheck.reason ||
          "Video path does not belong to this subject's video folder.",
      };
    }
  }
  const isHls = isHlsManifestPath(videoPath);

  const gatekeeperBase = process.env.MEDIA_GATEKEEPER_URL?.trim();
  const gatekeeperSecret = process.env.MEDIA_SIGNING_SECRET?.trim();

  if (
    isHls &&
    videoPath &&
    gatekeeperBase &&
    gatekeeperSecret &&
    gatekeeperSecret.length >= 32
  ) {
    const reqHeaders = await headers();
    const userAgent = reqHeaders.get("user-agent") || "";
    const signedUrl = signMediaGatekeeperUrl({
      baseUrl: gatekeeperBase,
      storagePath: videoPath,
      ttlSeconds: 20,
      secret: gatekeeperSecret,
      userAgent,
    });

    return {
      ok: true,
      url: signedUrl,
      isHls: true,
    };
  }

  let ticket: string;
  try {
    ticket = createDrmStreamTicket({
      userId: auth.user.id,
      deviceToken: auth.user.deviceBindingHash,
      topicId: auth.topic.id,
      intent: "video",
      ttlSeconds: 10800,
    });
  } catch {
    return {
      ok: false,
      error: "DRM media service is temporarily unavailable.",
    };
  }

  const url = `/api/notes/video/${encodeURIComponent(
    auth.topic.id
  )}?intent=video&ticket=${encodeURIComponent(ticket)}`;

  return {
    ok: true,
    url,
    ticket,
    isHls,
  };
}

/**
 * Mints a short-lived, single-use, device-bound DRM ticket for streaming a single
 * combined Unit/Chapter PDF into the frameless PDF.js reader.
 */
export async function issueUnitDrmTicket(unitId: string): Promise<{
  ok: boolean;
  url?: string;
  ticket?: string;
  decryptionKey?: string;
  error?: string;
}> {
  if (!unitId) {
    return { ok: false, error: "Invalid unit ID." };
  }

  const auth = await authorizeStudentUnitAccess({
    unitId,
    accessMode: "free_library",
  });
  if (!auth.ok) {
    return { ok: false, error: auth.error };
  }

  // Throttle free-library PDF ticket minting to deter automated bulk scraping across all 181 subjects
  const rl = consumeSlidingWindowRateLimit({
    namespace: "free_library_ticket",
    identifier: auth.user.id,
    limit: 30,
    windowSeconds: 600,
  });
  if (!rl.allowed) {
    return {
      ok: false,
      error: `Too many study documents opened in a short period. Please wait ${rl.retryAfterSeconds}s and try again.`,
    };
  }

  let ticket: string;
  let decryptionKey: string;
  try {
    ticket = createDrmStreamTicket({
      userId: auth.user.id,
      deviceToken: auth.user.deviceBindingHash,
      topicId: auth.unit.id,
      intent: "unit_view",
      ttlSeconds: 60,
    });
    decryptionKey = deriveTicketAesKeyHex(ticket);
  } catch {
    return {
      ok: false,
      error: "DRM media service is temporarily unavailable.",
    };
  }

  const url = `/api/notes/unit-pdf/${encodeURIComponent(
    auth.unit.id
  )}?intent=unit_view&ticket=${encodeURIComponent(ticket)}`;

  return {
    ok: true,
    url,
    ticket,
    decryptionKey,
  };
}

export type ProtectedPdfKind = "short_notes_view" | "ppt_view" | "pyq_view";

/**
 * Mints a short-lived, single-use, device-bound DRM ticket for streaming
 * Short Notes, Teacher PPTs, or multi-page PYQ PDFs into the frameless PDF.js reader.
 */
export async function issueProtectedPdfTicket(
  kind: ProtectedPdfKind,
  resourceId: string
): Promise<{
  ok: boolean;
  url?: string;
  ticket?: string;
  decryptionKey?: string;
  error?: string;
}> {
  if (!resourceId) {
    return { ok: false, error: "Invalid resource ID." };
  }

  let userId: string;
  let deviceBindingHash: string;
  let verifiedId: string;

  if (kind === "short_notes_view") {
    const auth = await authorizeStudentUnitAccess({
      unitId: resourceId,
      accessMode: "paid_entitlement",
    });
    if (!auth.ok) return { ok: false, error: auth.error };
    if (
      !auth.unit.short_notes_storage_path ||
      !auth.unit.short_notes_storage_path.trim()
    ) {
      return {
        ok: false,
        error: "Short notes have not been uploaded for this chapter yet.",
      };
    }
    userId = auth.user.id;
    deviceBindingHash = auth.user.deviceBindingHash;
    verifiedId = auth.unit.id;
  } else if (kind === "ppt_view") {
    const auth = await authorizeStudentTopicAccess({
      topicId: resourceId,
      intent: "ppt_view",
    });
    if (!auth.ok) return { ok: false, error: auth.error };
    userId = auth.user.id;
    deviceBindingHash = auth.user.deviceBindingHash;
    verifiedId = auth.topic.id;
  } else if (kind === "pyq_view") {
    const auth = await authorizeStudentPyqAccess({ pyqId: resourceId });
    if (!auth.ok) return { ok: false, error: auth.error };

    const rl = consumeSlidingWindowRateLimit({
      namespace: "free_library_ticket",
      identifier: auth.user.id,
      limit: 30,
      windowSeconds: 600,
    });
    if (!rl.allowed) {
      return {
        ok: false,
        error: `Too many study documents opened in a short period. Please wait ${rl.retryAfterSeconds}s and try again.`,
      };
    }

    userId = auth.user.id;
    deviceBindingHash = auth.user.deviceBindingHash;
    verifiedId = auth.pyq.id;
  } else {
    return { ok: false, error: "Unsupported document type." };
  }

  let ticket: string;
  let decryptionKey: string;
  try {
    ticket = createDrmStreamTicket({
      userId,
      deviceToken: deviceBindingHash,
      topicId: verifiedId,
      intent: kind,
      ttlSeconds: 60,
    });
    decryptionKey = deriveTicketAesKeyHex(ticket);
  } catch {
    return {
      ok: false,
      error: "DRM media service is temporarily unavailable.",
    };
  }

  const url = `/api/notes/document/${encodeURIComponent(
    verifiedId
  )}?intent=${encodeURIComponent(kind)}&ticket=${encodeURIComponent(ticket)}`;

  return { ok: true, url, ticket, decryptionKey };
}
