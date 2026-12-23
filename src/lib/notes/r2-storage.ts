import crypto from "node:crypto";
import { createClient } from "@supabase/supabase-js";

function sha256Hex(data: string | Buffer): string {
  return crypto.createHash("sha256").update(data).digest("hex");
}

function hmacSha256(key: string | Buffer, data: string): Buffer {
  return crypto.createHmac("sha256", key).update(data, "utf8").digest();
}

/**
 * KEEP IN SYNC with `qoncepto-studio/src/lib/r2/paths.ts`.
 * Converts any string or number into a clean, lowercase, underscore-separated slug
 * safe for Cloudflare R2 object keys (e.g., "BS-PH101" -> "bs_ph101",
 * "Simple Harmonic Motion" -> "simple_harmonic_motion", "1.1" -> "1_1").
 */
export function toStorageSlug(
  input: string | number | null | undefined,
  fallback = "item"
): string {
  if (input === null || input === undefined) return fallback;
  const cleaned = String(input)
    .toLowerCase()
    .trim()
    .replace(/['’`]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return cleaned || fallback;
}

export interface CanonicalR2PathParams {
  universityShortName?: string | null;
  subjectCode: string | null | undefined;
  unitNumber: number | string | null | undefined;
  unitTitle: string | null | undefined;
  topicNumber: string | number | null | undefined;
  topicTitle: string | null | undefined;
}

/**
 * Builds the canonical 4-level Cloudflare R2 path for a single combined Unit/Chapter PDF:
 * `<university>/<subject_code>/unit_<N>_<unit_name>/unit_<N>_notes.pdf`
 * Example: `makaut/bs_ph101/unit_1_simple_harmonic_motion/unit_1_notes.pdf`
 */
export function buildCanonicalR2UnitNotePath(params: {
  universityShortName?: string | null;
  subjectCode: string | null | undefined;
  unitNumber: number | string | null | undefined;
  unitTitle: string | null | undefined;
}): string {
  const uniSlug = toStorageSlug(params.universityShortName, "makaut");
  const subjectSlug = toStorageSlug(params.subjectCode, "subject");
  const unitNum = toStorageSlug(params.unitNumber, "1");
  const unitTitleSlug = toStorageSlug(params.unitTitle, "module");
  const unitFolder = `unit_${unitNum}_${unitTitleSlug}`;
  return `${uniSlug}/${subjectSlug}/${unitFolder}/unit_${unitNum}_notes.pdf`;
}

/**
 * Builds the canonical Cloudflare R2 path for a Chapter Short Notes PDF (`short-notes-bucket`):
 * `<university>/<subject_code>/unit_<N>_<unit_name>/unit_<N>_short_notes.pdf`
 */
export function buildCanonicalR2ShortNotesPath(params: {
  universityShortName?: string | null;
  subjectCode: string | null | undefined;
  unitNumber: number | string | null | undefined;
  unitTitle: string | null | undefined;
}): string {
  const uniSlug = toStorageSlug(params.universityShortName, "makaut");
  const subjectSlug = toStorageSlug(params.subjectCode, "subject");
  const unitNum = toStorageSlug(params.unitNumber, "1");
  const unitTitleSlug = toStorageSlug(params.unitTitle, "module");
  const unitFolder = `unit_${unitNum}_${unitTitleSlug}`;
  return `${uniSlug}/${subjectSlug}/${unitFolder}/unit_${unitNum}_short_notes.pdf`;
}

/**
 * Builds the canonical Cloudflare R2 folder prefix for a multi-part topic video lecture (`videos-bucket`):
 * `<university>/<subject_code>/unit_<N>_<unit_name>/topic_<X_Y>_<topic_name>/part_<K>/v<V>/`
 * Matches the live pre-created R2 topic folder skeleton and `media-gatekeeper` flat cookie scope.
 */
export function buildCanonicalR2TopicVideoPartPrefix(
  params: CanonicalR2PathParams & {
    partNumber: number;
    version?: number;
  }
): string {
  const uniSlug = toStorageSlug(params.universityShortName, "makaut");
  const subjectSlug = toStorageSlug(params.subjectCode, "subject");
  const unitNum = toStorageSlug(params.unitNumber, "1");
  const unitTitleSlug = toStorageSlug(params.unitTitle, "module");
  const unitFolder = `unit_${unitNum}_${unitTitleSlug}`;
  const topicNumSlug = toStorageSlug(params.topicNumber, "1_1");
  const topicTitleSlug = toStorageSlug(params.topicTitle, "topic");
  const topicFolder = `topic_${topicNumSlug}_${topicTitleSlug}`;
  const partNum = Math.max(1, Math.floor(params.partNumber || 1));
  const version = Math.max(1, Math.floor(params.version || 1));

  return `${uniSlug}/${subjectSlug}/${unitFolder}/${topicFolder}/part_${partNum}/v${version}/`;
}

/**
 * Builds the canonical Cloudflare R2 path for a per-part Teacher PPT PDF (`teacher-ppt-bucket`):
 * `<university>/<subject_code>/unit_<N>_<unit_name>/topic_<X_Y>_<topic_name>/part_<K>/slides.pdf`
 */
export function buildCanonicalR2TopicPartPptPath(
  params: CanonicalR2PathParams & {
    partNumber: number;
  }
): string {
  const uniSlug = toStorageSlug(params.universityShortName, "makaut");
  const subjectSlug = toStorageSlug(params.subjectCode, "subject");
  const unitNum = toStorageSlug(params.unitNumber, "1");
  const unitTitleSlug = toStorageSlug(params.unitTitle, "module");
  const unitFolder = `unit_${unitNum}_${unitTitleSlug}`;
  const topicNumSlug = toStorageSlug(params.topicNumber, "1_1");
  const topicTitleSlug = toStorageSlug(params.topicTitle, "topic");
  const topicFolder = `topic_${topicNumSlug}_${topicTitleSlug}`;
  const partNum = Math.max(1, Math.floor(params.partNumber || 1));

  return `${uniSlug}/${subjectSlug}/${unitFolder}/${topicFolder}/part_${partNum}/slides.pdf`;
}

/**
 * Builds the canonical Cloudflare R2 path for a year-wise PYQ PDF (`pyq-bucket`):
 * `<university>/<subject_code>/pyq_<exam_year>.pdf`
 */
export function buildCanonicalR2PyqPath(params: {
  universityShortName?: string | null;
  subjectCode: string | null | undefined;
  examYear: number;
}): string {
  const uniSlug = toStorageSlug(params.universityShortName, "makaut");
  const subjectSlug = toStorageSlug(params.subjectCode, "subject");
  const year = Math.floor(params.examYear);
  return `${uniSlug}/${subjectSlug}/pyq_${year}.pdf`;
}

/**
 * Builds the canonical 4-level Cloudflare R2 path for a topic video lecture:
 * `<university>/<subject_code>/unit_<N>_<unit_name>/lecture_<X_Y>_<topic_name>.mp4`
 * Example: `makaut/bs_ph101/unit_1_simple_harmonic_motion/lecture_1_1_introduction.mp4`
 */
export function buildCanonicalR2VideoPath(
  params: CanonicalR2PathParams
): string {
  const uniSlug = toStorageSlug(params.universityShortName, "makaut");
  const subjectSlug = toStorageSlug(params.subjectCode, "subject");
  const unitNum = toStorageSlug(params.unitNumber, "1");
  const unitTitleSlug = toStorageSlug(params.unitTitle, "module");
  const unitFolder = `unit_${unitNum}_${unitTitleSlug}`;
  const topicNumSlug = toStorageSlug(params.topicNumber, "1_1");
  const topicTitleSlug = toStorageSlug(params.topicTitle, "lecture");
  const videoFile = `lecture_${topicNumSlug}_${topicTitleSlug}.mp4`;

  return `${uniSlug}/${subjectSlug}/${unitFolder}/${videoFile}`;
}

const SAFE_R2_STORAGE_PATH_REGEX = /^[a-zA-Z0-9/._-]+$/;

export interface VideoPathScopeParams {
  storagePath: string | null | undefined;
  subjectCode: string | null | undefined;
  unitNumber?: number | null;
}

export interface VideoPathValidationResult {
  valid: boolean;
  normalizedPath?: string;
  reason?: string;
}

/**
 * Verifies that a topic's stored R2 video path strictly belongs to the owning
 * subject's `subject_code` directory (and chapter `unit_<N>` folder when present).
 *
 * Subjects are grouped by semester on the student side, while backend R2 storage
 * keys are organized by subject code (e.g. `makaut/bs_ph101/unit_9_.../master.m3u8`).
 * This guard guarantees a topic in one subject can never open or stream a video
 * path belonging to another subject or chapter.
 */
export function validateTopicVideoStoragePath(
  params: VideoPathScopeParams
): VideoPathValidationResult {
  const rawPath = params.storagePath?.trim();
  if (!rawPath) {
    return { valid: false, reason: "Video storage path is missing." };
  }

  const cleanPath = rawPath.replace(/^\/+/, "");
  if (
    !cleanPath ||
    cleanPath.includes("..") ||
    cleanPath.includes("\\") ||
    cleanPath.includes("%") ||
    cleanPath.includes("://") ||
    !SAFE_R2_STORAGE_PATH_REGEX.test(cleanPath)
  ) {
    return { valid: false, reason: "Invalid or unsafe video storage path." };
  }

  const segments = cleanPath.split("/").filter(Boolean);
  if (segments.length < 2) {
    return {
      valid: false,
      reason: "Video storage path must be scoped inside a subject directory.",
    };
  }

  const expectedSubjectSlug = toStorageSlug(params.subjectCode, "");
  if (!expectedSubjectSlug) {
    return { valid: false, reason: "Subject code is missing." };
  }
  const expectedCompactCode = expectedSubjectSlug.replace(/_/g, "");

  // Subject code lives in the top directory slots:
  // `<subject_code>/...`, `<university>/<subject_code>/...`, or `<prefix>/<university>/<subject_code>/...`
  const dirSegments = segments.slice(0, -1);
  const subjectSlotIdx = dirSegments.slice(0, 3).findIndex((seg) => {
    const segSlug = toStorageSlug(seg, "");
    if (!segSlug) return false;
    if (segSlug === expectedSubjectSlug) return true;
    const segCompact = segSlug.replace(/_/g, "");
    return expectedCompactCode.length >= 4 && segCompact === expectedCompactCode;
  });

  if (subjectSlotIdx === -1) {
    return {
      valid: false,
      reason:
        "Access denied: Video storage path does not belong to this subject's video folder.",
    };
  }

  // If a `unit_<N>` / `chapter_<N>` folder segment is present after the subject code,
  // verify it matches the requested chapter unit number.
  if (
    typeof params.unitNumber === "number" &&
    Number.isInteger(params.unitNumber) &&
    params.unitNumber > 0
  ) {
    const postSubjectDirs = dirSegments.slice(subjectSlotIdx + 1);
    for (const seg of postSubjectDirs) {
      const segSlug = toStorageSlug(seg, "");
      const unitMatch = segSlug.match(/^(?:unit|chapter)_?(\d+)(?:_|$)/);
      if (unitMatch) {
        const pathUnitNumber = Number.parseInt(unitMatch[1], 10);
        if (pathUnitNumber !== params.unitNumber) {
          return {
            valid: false,
            reason:
              "Access denied: Video storage path belongs to a different chapter unit.",
          };
        }
        break;
      }
    }
  }

  return { valid: true, normalizedPath: cleanPath };
}

export interface PrivateStudyStreamResult {
  body: ReadableStream<Uint8Array>;
  status: number;
  contentType: string | null;
  contentLength: string | null;
  contentRange: string | null;
  acceptRanges: string;
  etag: string | null;
}

/**
 * Issues a signed AWS Signature V4 GET request to a private Cloudflare R2 bucket.
 * Optionally forwards an HTTP Range header for partial chunk streaming.
 */
async function sendSignedR2GetRequest(
  storagePath: string,
  bucketOverride?: string,
  rangeHeader?: string | null
): Promise<Response | null> {
  const accountId = process.env.R2_ACCOUNT_ID;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
  const bucketName =
    bucketOverride || process.env.R2_BUCKET_NAME || "notes-bucket";

  if (!accountId || !accessKeyId || !secretAccessKey) {
    return null;
  }

  const cleanKey = storagePath.replace(/^\/+/, "");
  const encodedKey = cleanKey
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");

  const host = `${accountId}.r2.cloudflarestorage.com`;
  const canonicalUri = `/${bucketName}/${encodedKey}`;
  const endpoint = `https://${host}${canonicalUri}`;

  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const region = "auto";
  const service = "s3";

  const payloadHash = "UNSIGNED-PAYLOAD";
  const canonicalHeaders =
    `host:${host}\n` +
    `x-amz-content-sha256:${payloadHash}\n` +
    `x-amz-date:${amzDate}\n`;
  const signedHeaders = "host;x-amz-content-sha256;x-amz-date";

  const canonicalRequest = [
    "GET",
    canonicalUri,
    "",
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join("\n");

  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join("\n");

  const kDate = hmacSha256(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, region);
  const kService = hmacSha256(kRegion, service);
  const kSigning = hmacSha256(kService, "aws4_request");
  const signature = crypto
    .createHmac("sha256", kSigning)
    .update(stringToSign, "utf8")
    .digest("hex");

  const authorizationHeader =
    `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const headers: Record<string, string> = {
    Authorization: authorizationHeader,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate,
  };
  if (rangeHeader) {
    headers["Range"] = rangeHeader;
  }

  try {
    const response = await fetch(endpoint, {
      method: "GET",
      headers,
      cache: "no-store",
    });

    if (!response.ok && response.status !== 206) {
      return null;
    }

    return response;
  } catch {
    return null;
  }
}

/**
 * Fetches an object stream directly from a Private Cloudflare R2 Bucket without buffering in RAM.
 */
async function fetchStreamFromCloudflareR2(
  storagePath: string,
  bucketOverride?: string,
  rangeHeader?: string | null
): Promise<PrivateStudyStreamResult | null> {
  const response = await sendSignedR2GetRequest(
    storagePath,
    bucketOverride,
    rangeHeader
  );
  if (!response || !response.body) {
    return null;
  }

  return {
    body: response.body as ReadableStream<Uint8Array>,
    status: response.status,
    contentType: response.headers.get("content-type"),
    contentLength: response.headers.get("content-length"),
    contentRange: response.headers.get("content-range"),
    acceptRanges: response.headers.get("accept-ranges") || "bytes",
    etag: response.headers.get("etag"),
  };
}

/**
 * Fetches an object directly from a Private Cloudflare R2 Bucket using AWS Signature V4.
 * Works with ZERO custom domain required (`https://<ACCOUNT_ID>.r2.cloudflarestorage.com`).
 */
async function fetchFromCloudflareR2(
  storagePath: string,
  bucketOverride?: string
): Promise<Uint8Array | null> {
  const response = await sendSignedR2GetRequest(storagePath, bucketOverride);
  if (!response) {
    return null;
  }

  try {
    const arrayBuffer = await response.arrayBuffer();
    return new Uint8Array(arrayBuffer);
  } catch {
    return null;
  }
}

/**
 * Fetches an object stream from a Private Supabase Storage Bucket using the Service Role Key.
 */
async function fetchStreamFromSupabasePrivateBucket(
  bucket: string,
  storagePath: string
): Promise<PrivateStudyStreamResult | null> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceRoleKey || !storagePath) {
    return null;
  }

  try {
    const adminSupabase = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false },
    });

    const cleanPath = storagePath.replace(/^\/+/, "");
    const { data, error } = await adminSupabase.storage
      .from(bucket || "notes-bucket")
      .download(cleanPath);

    if (error || !data) {
      return null;
    }

    return {
      body: data.stream() as ReadableStream<Uint8Array>,
      status: 200,
      contentType: data.type || null,
      contentLength: String(data.size),
      contentRange: null,
      acceptRanges: "bytes",
      etag: null,
    };
  } catch {
    return null;
  }
}

/**
 * Fetches an object from a Private Supabase Storage Bucket using the Service Role Key.
 */
async function fetchFromSupabasePrivateBucket(
  bucket: string,
  storagePath: string
): Promise<Uint8Array | null> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceRoleKey || !storagePath) {
    return null;
  }

  try {
    const adminSupabase = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false },
    });

    const cleanPath = storagePath.replace(/^\/+/, "");
    const { data, error } = await adminSupabase.storage
      .from(bucket || "notes-bucket")
      .download(cleanPath);

    if (error || !data) {
      return null;
    }

    const arrayBuffer = await data.arrayBuffer();
    return new Uint8Array(arrayBuffer);
  } catch {
    return null;
  }
}

/**
 * Streams a raw PDF or media binary from Private Cloudflare R2 (primary)
 * or Private Supabase Storage Bucket (fallback) without buffering in Worker RAM.
 */
export async function fetchPrivateStudyStream(
  bucket: string,
  storagePath: string | null | undefined,
  rangeHeader?: string | null
): Promise<PrivateStudyStreamResult | null> {
  if (!storagePath) return null;

  const targetBucket = bucket || process.env.R2_BUCKET_NAME || "notes-bucket";

  // 1. Primary: Private Cloudflare R2 Bucket (S3 API with AWS Signature V4)
  const r2Stream = await fetchStreamFromCloudflareR2(
    storagePath,
    targetBucket,
    rangeHeader
  );
  if (r2Stream) {
    return r2Stream;
  }

  // 2. Fallback: Private Supabase Storage Bucket
  const sbStream = await fetchStreamFromSupabasePrivateBucket(
    targetBucket,
    storagePath
  );
  if (sbStream) {
    return sbStream;
  }

  return null;
}

/**
 * Retrieves a raw PDF or media binary from Private Cloudflare R2 (primary)
 * or Private Supabase Storage Bucket (fallback). Never exposes any public URL.
 */
export async function fetchPrivateStudyFile(
  bucket: string,
  storagePath: string | null | undefined
): Promise<Uint8Array | null> {
  if (!storagePath) return null;

  const targetBucket = bucket || process.env.R2_BUCKET_NAME || "notes-bucket";

  // 1. Primary: Private Cloudflare R2 Bucket (S3 API with AWS Signature V4)
  const r2Bytes = await fetchFromCloudflareR2(storagePath, targetBucket);
  if (r2Bytes && r2Bytes.byteLength > 0) {
    return r2Bytes;
  }

  // 2. Fallback: Private Supabase Storage Bucket
  const sbBytes = await fetchFromSupabasePrivateBucket(
    targetBucket,
    storagePath
  );
  if (sbBytes && sbBytes.byteLength > 0) {
    return sbBytes;
  }

  return null;
}

/**
 * Uploads a buffer or Uint8Array directly to Cloudflare R2 using AWS Signature V4.
 */
export async function uploadToCloudflareR2(
  storagePath: string,
  fileBytes: Uint8Array,
  contentType = "application/pdf",
  bucketOverride?: string
): Promise<{ success: boolean; error?: string }> {
  const accountId = process.env.R2_ACCOUNT_ID;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
  const bucketName =
    bucketOverride || process.env.R2_BUCKET_NAME || "notes-bucket";

  if (!accountId || !accessKeyId || !secretAccessKey) {
    return { success: false, error: "Missing R2 credentials in environment." };
  }

  const cleanKey = storagePath.replace(/^\/+/, "");
  const encodedKey = cleanKey
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");

  const host = `${accountId}.r2.cloudflarestorage.com`;
  const canonicalUri = `/${bucketName}/${encodedKey}`;
  const endpoint = `https://${host}${canonicalUri}`;

  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const region = "auto";
  const service = "s3";

  const buffer = Buffer.from(fileBytes);
  const payloadHash = sha256Hex(buffer);
  const canonicalHeaders =
    `content-type:${contentType}\n` +
    `host:${host}\n` +
    `x-amz-content-sha256:${payloadHash}\n` +
    `x-amz-date:${amzDate}\n`;
  const signedHeaders = "content-type;host;x-amz-content-sha256;x-amz-date";

  const canonicalRequest = [
    "PUT",
    canonicalUri,
    "",
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join("\n");

  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join("\n");

  const kDate = hmacSha256(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, region);
  const kService = hmacSha256(kRegion, service);
  const kSigning = hmacSha256(kService, "aws4_request");
  const signature = crypto
    .createHmac("sha256", kSigning)
    .update(stringToSign, "utf8")
    .digest("hex");

  const authorizationHeader =
    `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  try {
    const response = await fetch(endpoint, {
      method: "PUT",
      headers: {
        Authorization: authorizationHeader,
        "content-type": contentType,
        "x-amz-content-sha256": payloadHash,
        "x-amz-date": amzDate,
      },
      body: buffer,
    });

    if (!response.ok) {
      const errText = await response.text();
      return {
        success: false,
        error: `R2 PUT failed [${response.status}]: ${errText}`,
      };
    }

    return { success: true };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return { success: false, error: msg };
  }
}
