"use server";

import { headers } from "next/headers";
import {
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

  const auth = await authorizeStudentUnitAccess({ unitId });
  if (!auth.ok) {
    return { ok: false, error: auth.error };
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
