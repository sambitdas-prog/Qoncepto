-- =============================================================================
-- Qoncepto Migration: Single Unit/Chapter PDF + Topic `start_page` Indexing
-- =============================================================================
-- Enables uploading ONE combined PDF per Unit/Chapter in Cloudflare R2 while
-- allowing instant 0ms topic jumping and scroll-spy highlighting in the reader.
-- Fully backward-compatible: units without `pdf_storage_path` continue to fall
-- back seamlessly to per-topic PDFs.
-- =============================================================================

BEGIN;

-- 1. Add unit-level PDF storage metadata on `public.subject_note_units`
ALTER TABLE public.subject_note_units
  ADD COLUMN IF NOT EXISTS pdf_storage_bucket text NOT NULL DEFAULT 'notes-bucket',
  ADD COLUMN IF NOT EXISTS pdf_storage_path   text,
  ADD COLUMN IF NOT EXISTS pdf_page_count     integer,
  ADD COLUMN IF NOT EXISTS updated_at         timestamptz NOT NULL DEFAULT now();

-- 2. Add 1-based `start_page` pointer on `public.subject_note_topics`
ALTER TABLE public.subject_note_topics
  ADD COLUMN IF NOT EXISTS start_page integer
  CHECK (start_page IS NULL OR start_page >= 1);

CREATE INDEX IF NOT EXISTS idx_subject_note_topics_unit_start_page
  ON public.subject_note_topics (note_unit_id, start_page)
  WHERE is_active = true AND start_page IS NOT NULL;

COMMIT;
