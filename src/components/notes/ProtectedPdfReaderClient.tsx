"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ChevronRight, PlayCircle } from "lucide-react";
import {
  issueProtectedPdfTicket,
  type ProtectedPdfKind,
} from "@/app/app/subjects/[subjectId]/notes/actions";
import { SecurePdfCanvasViewer } from "@/components/notes/SecurePdfCanvasViewer";
import { MarkCompletedButton } from "@/components/progress/MarkCompletedButton";

type ProtectedPdfReaderClientProps = {
  subjectId: string;
  subjectName: string;
  backHref: string;
  backLabel: string;
  titleLabel: string;
  kind: ProtectedPdfKind;
  resourceId: string;
  studentName?: string;
  studentEmail?: string;
  hasUploadedFile: boolean;
  landscape?: boolean;
  completionResourceType?: "short_notes" | "ppt";
  watchLectureHref?: string | null;
};

const BOOKMARKS_STORAGE_KEY = "qoncepto_bookmarked_docs";

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(new ArrayBuffer(hex.length / 2));
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

async function decryptPdfPayload(
  encryptedBuffer: ArrayBuffer,
  keyHex: string
): Promise<Uint8Array> {
  const payload = new Uint8Array(encryptedBuffer);
  if (payload.byteLength <= 28) {
    throw new Error("Encrypted document payload is truncated.");
  }
  const iv = payload.slice(0, 12);
  const cipherWithTag = payload.slice(12);
  const rawKey = hexToBytes(keyHex);
  try {
    const cryptoKey = await window.crypto.subtle.importKey(
      "raw",
      rawKey,
      { name: "AES-GCM" },
      false,
      ["decrypt"]
    );
    const plainBuffer = await window.crypto.subtle.decrypt(
      { name: "AES-GCM", iv },
      cryptoKey,
      cipherWithTag
    );
    return new Uint8Array(plainBuffer);
  } finally {
    rawKey.fill(0);
  }
}

function readBookmarkedIds(): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.localStorage.getItem(BOOKMARKS_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

const NOOP = () => {};

/**
 * Reusable frameless encrypted PDF reader (NO LHS sidebar) for Short Notes,
 * landscape Teacher PPTs, and multi-page PYQ question papers.
 */
export function ProtectedPdfReaderClient({
  subjectId,
  subjectName,
  backHref,
  backLabel,
  titleLabel,
  kind,
  resourceId,
  studentName = "Student",
  studentEmail = "",
  hasUploadedFile,
  landscape = false,
  completionResourceType,
  watchLectureHref,
}: ProtectedPdfReaderClientProps) {
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);
  const [isLoading, setIsLoading] = useState(hasUploadedFile);
  const [error, setError] = useState<string | null>(
    hasUploadedFile ? null : "This document has not been uploaded yet."
  );
  const [isPdfReady, setIsPdfReady] = useState(hasUploadedFile);
  const [bookmarkedIds, setBookmarkedIds] = useState<Set<string>>(
    () => new Set()
  );

  const reqSeqRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const bookmarkKey = `${kind}:${resourceId}`;
  const isBookmarked = bookmarkedIds.has(bookmarkKey);

  useEffect(() => {
    queueMicrotask(() => setBookmarkedIds(readBookmarkedIds()));
  }, []);

  const handleToggleBookmark = useCallback(() => {
    setBookmarkedIds((prev) => {
      const next = new Set(prev);
      if (next.has(bookmarkKey)) {
        next.delete(bookmarkKey);
      } else {
        next.add(bookmarkKey);
      }
      try {
        window.localStorage.setItem(
          BOOKMARKS_STORAGE_KEY,
          JSON.stringify(Array.from(next))
        );
      } catch {
        // Ignore storage restrictions
      }
      return next;
    });
  }, [bookmarkKey]);

  const loadDocument = useCallback(async () => {
    if (!hasUploadedFile) {
      setPdfBytes(null);
      setIsLoading(false);
      setError("This document has not been uploaded yet.");
      return;
    }

    const reqSeq = ++reqSeqRef.current;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const isStale = () =>
      controller.signal.aborted || reqSeqRef.current !== reqSeq;

    setIsLoading(true);
    setError(null);
    setPdfBytes(null);
    setIsPdfReady(false);

    try {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const ticketRes = await issueProtectedPdfTicket(kind, resourceId);
          if (isStale()) return;

          if (!ticketRes.ok || !ticketRes.url || !ticketRes.decryptionKey) {
            setError(ticketRes.error || "Unable to authorize secure document.");
            return;
          }

          const response = await fetch(ticketRes.url, {
            method: "GET",
            headers: { "X-Qoncepto-Viewer": "1" },
            cache: "no-store",
            signal: controller.signal,
          });
          if (isStale()) return;

          if (!response.ok) {
            if (
              (response.status >= 500 || response.status === 429) &&
              attempt === 0
            ) {
              await new Promise((r) => window.setTimeout(r, 250));
              if (isStale()) return;
              continue;
            }
            setError(
              response.status === 404
                ? "This document has not been uploaded yet."
                : "Could not load document. Your session or one-time stream ticket may have expired."
            );
            return;
          }

          const encryptedBuffer = await response.arrayBuffer();
          if (isStale()) return;
          const decryptedBytes = await decryptPdfPayload(
            encryptedBuffer,
            ticketRes.decryptionKey
          );
          if (isStale()) return;
          setPdfBytes(decryptedBytes);
          setIsPdfReady(true);
          return;
        } catch {
          if (isStale()) return;
          if (attempt === 0) {
            await new Promise((r) => window.setTimeout(r, 250));
            if (isStale()) return;
            continue;
          }
          setError("Network error while loading secured document.");
          return;
        }
      }
    } finally {
      if (reqSeqRef.current === reqSeq) {
        setIsLoading(false);
      }
    }
  }, [hasUploadedFile, kind, resourceId]);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) void loadDocument();
    });
    return () => {
      cancelled = true;
      reqSeqRef.current += 1;
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, [loadDocument]);

  return (
    <div className="h-screen h-[100dvh] w-full overflow-hidden flex flex-col bg-[#F4F5F7] dark:bg-[#0C1014] text-slate-900 dark:text-slate-100 antialiased">
      {/* Minimal Top Header (fade edge, no solid border) */}
      <header className="relative h-13 shrink-0 bg-[#F4F5F7]/90 dark:bg-[#0C1014]/92 backdrop-blur-md px-3 sm:px-5 flex items-center justify-between gap-3 z-20">
        <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1">
          <Link
            href={backHref}
            className="inline-flex items-center gap-1.5 h-8 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white transition-colors shrink-0"
          >
            <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
            <span>{backLabel}</span>
          </Link>

          <span
            aria-hidden="true"
            className="h-3.5 w-px bg-slate-200/90 dark:bg-white/12 shrink-0"
          />

          <nav
            aria-label="Breadcrumb"
            className="flex items-center gap-1.5 text-xs min-w-0"
          >
            <span className="hidden sm:inline text-slate-500 dark:text-slate-400 truncate max-w-[180px] md:max-w-[240px]">
              {subjectName}
            </span>
            <ChevronRight className="hidden sm:block h-3.5 w-3.5 text-slate-300 dark:text-slate-600 shrink-0" />
            <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">
              {titleLabel}
            </span>
          </nav>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {completionResourceType && (
            <MarkCompletedButton
              subjectId={subjectId}
              resourceType={completionResourceType}
              resourceId={resourceId}
              hasPublishedContent={Boolean(hasUploadedFile && isPdfReady)}
              requiresBatch
              compact
            />
          )}

          {watchLectureHref && (
            <Link
              href={watchLectureHref}
              aria-label="Watch video lecture"
              title="Watch video lecture"
              className="h-8 w-8 sm:w-auto sm:px-2.5 rounded-lg inline-flex items-center justify-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-white/10 hover:text-[#5B4DFF] dark:hover:text-[#A5B4FC] transition-colors shrink-0"
            >
              <PlayCircle className="h-4 w-4 text-[#5B4DFF] dark:text-[#A5B4FC] shrink-0" />
              <span className="hidden sm:inline">Lecture</span>
            </Link>
          )}
        </div>

        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-full h-5 bg-gradient-to-b from-[#F4F5F7]/90 via-[#F4F5F7]/40 dark:from-[#0C1014]/90 dark:via-[#0C1014]/40 to-transparent"
        />
      </header>

      {/* Frameless Secure PDF Viewer (no LHS sidebar) */}
      <div className="flex-1 min-h-0 flex overflow-hidden relative">
        <SecurePdfCanvasViewer
          pdfBytes={pdfBytes}
          isLoading={isLoading}
          error={error}
          studentWatermark={studentEmail || studentName}
          isBookmarked={isBookmarked}
          onToggleBookmark={handleToggleBookmark}
          isFocusMode
          onToggleFocusMode={NOOP}
          onReload={hasUploadedFile ? () => void loadDocument() : undefined}
          maxSheetWidth={landscape ? 980 : 660}
          showFocusButton={false}
        />
      </div>
    </div>
  );
}
