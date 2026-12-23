"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { SecurePdfCanvasViewer } from "@/components/notes/SecurePdfCanvasViewer";
import type { NoteUnit, Topic } from "@/components/notes/UnitSection";
import { issueUnitDrmTicket } from "@/app/app/subjects/[subjectId]/notes/actions";

type TopicReaderWorkspaceProps = {
  studentName?: string;
  studentEmail?: string;
  unit: NoteUnit;
  topic: Topic | null;
  isFocusMode: boolean;
  onToggleFocusMode: () => void;
  jumpRequest?: { page: number; seq: number } | null;
  onActivePageChange?: (pageNumber: number) => void;
  onPdfLoaded?: (loaded: boolean) => void;
};

const BOOKMARKS_STORAGE_KEY = "qoncepto_bookmarked_topics";

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(new ArrayBuffer(hex.length / 2));
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

async function decryptUnitPdfPayload(
  encryptedBuffer: ArrayBuffer,
  keyHex: string
): Promise<Uint8Array> {
  const payload = new Uint8Array(encryptedBuffer);
  if (payload.byteLength <= 28) {
    throw new Error("Encrypted study notes payload is truncated.");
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

function readBookmarkedTopicIds(): Set<string> {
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

export function TopicReaderWorkspace({
  studentName = "Student",
  studentEmail = "",
  unit,
  topic,
  isFocusMode,
  onToggleFocusMode,
  jumpRequest,
  onActivePageChange,
  onPdfLoaded,
}: TopicReaderWorkspaceProps) {
  const [bookmarkedIds, setBookmarkedIds] = useState<Set<string>>(
    () => new Set()
  );

  // Hydrate persisted topic bookmarks after mount to avoid SSR hydration mismatch
  useEffect(() => {
    queueMicrotask(() => {
      setBookmarkedIds(readBookmarkedTopicIds());
    });
  }, []);

  // In-memory PDF bytes (never exposed as a downloadable blob URL)
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);
  const [isPdfLoading, setIsPdfLoading] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const pdfRequestSeqRef = useRef(0);
  const pdfAbortControllerRef = useRef<AbortController | null>(null);

  const currentTopicId = topic?.id ?? null;
  const isBookmarked = Boolean(
    currentTopicId && bookmarkedIds.has(currentTopicId)
  );

  const handleToggleBookmark = useCallback(() => {
    if (!currentTopicId) return;
    setBookmarkedIds((prev) => {
      const next = new Set(prev);
      if (next.has(currentTopicId)) {
        next.delete(currentTopicId);
      } else {
        next.add(currentTopicId);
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
  }, [currentTopicId]);

  /**
   * Fetches the single combined Chapter/Unit PDF once per chapter for instant
   * 0ms topic page-jumping. Bytes stay in-memory only.
   */
  const loadSecuredUnitPdf = useCallback(async (unitId: string) => {
    const reqSeq = ++pdfRequestSeqRef.current;
    pdfAbortControllerRef.current?.abort();
    const controller = new AbortController();
    pdfAbortControllerRef.current = controller;
    const isStale = () =>
      controller.signal.aborted || pdfRequestSeqRef.current !== reqSeq;

    setIsPdfLoading(true);
    setPdfError(null);
    setPdfBytes(null);
    onPdfLoaded?.(false);

    try {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const ticketRes = await issueUnitDrmTicket(unitId);
          if (isStale()) return;

          if (!ticketRes.ok || !ticketRes.url || !ticketRes.decryptionKey) {
            setPdfError(
              ticketRes.error || "Unable to authorize secure study notes."
            );
            return;
          }

          const response = await fetch(ticketRes.url, {
            method: "GET",
            headers: {
              "X-Qoncepto-Viewer": "1",
            },
            cache: "no-store",
            signal: controller.signal,
          });
          if (isStale()) return;

          if (!response.ok) {
            if ((response.status >= 500 || response.status === 429) && attempt === 0) {
              await new Promise((r) => window.setTimeout(r, 250));
              if (isStale()) return;
              continue;
            }
            setPdfError(
              response.status === 404
                ? "No study notes have been uploaded for this chapter yet."
                : "Could not load study notes. Your session or one-time stream ticket may have expired."
            );
            return;
          }

          const encryptedBuffer = await response.arrayBuffer();
          if (isStale()) return;
          const decryptedBytes = await decryptUnitPdfPayload(
            encryptedBuffer,
            ticketRes.decryptionKey
          );
          if (isStale()) return;
          setPdfBytes(decryptedBytes);
          onPdfLoaded?.(true);
          return;
        } catch {
          if (isStale()) return;
          if (attempt === 0) {
            await new Promise((r) => window.setTimeout(r, 250));
            if (isStale()) return;
            continue;
          }
          setPdfError("Network error while loading secured study notes.");
          return;
        }
      }
    } finally {
      if (pdfRequestSeqRef.current === reqSeq) {
        setIsPdfLoading(false);
      }
    }
  }, [onPdfLoaded]);

  // Fetch the combined Chapter PDF ONCE per unit (never re-fetch when clicking topics!)
  useEffect(() => {
    let cancelled = false;
    if (!unit.id) {
      queueMicrotask(() => {
        if (cancelled) return;
        setPdfBytes(null);
        setPdfError(null);
        setIsPdfLoading(false);
      });
      return () => {
        cancelled = true;
      };
    }
    queueMicrotask(() => {
      if (cancelled) return;
      void loadSecuredUnitPdf(unit.id);
    });
    return () => {
      cancelled = true;
      pdfRequestSeqRef.current += 1;
      pdfAbortControllerRef.current?.abort();
      pdfAbortControllerRef.current = null;
    };
  }, [unit.id, loadSecuredUnitPdf]);

  return (
    <SecurePdfCanvasViewer
      pdfBytes={pdfBytes}
      isLoading={isPdfLoading}
      error={pdfError}
      studentWatermark={studentEmail || studentName}
      isBookmarked={isBookmarked}
      onToggleBookmark={handleToggleBookmark}
      isFocusMode={isFocusMode}
      onToggleFocusMode={onToggleFocusMode}
      jumpRequest={jumpRequest}
      onActivePageChange={onActivePageChange}
      onReload={unit.id ? () => void loadSecuredUnitPdf(unit.id) : undefined}
    />
  );
}
