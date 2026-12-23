-- =============================================================================
-- Qoncepto Migration: Dedicated Buckets for Short Notes/PPTs & PYQs Table
-- =============================================================================
-- 1. Points default buckets for Short Notes -> `short-notes-bucket` and
--    Teacher PPTs -> `teacher-ppt-bucket`.
-- 2. Creates `public.subject_pyqs` for year-wise multi-page PYQ PDFs stored in
--    `pyq-bucket` under strict Zero-Trust RLS lockdown.
-- =============================================================================

BEGIN;

ALTER TABLE public.subject_note_units
  ALTER COLUMN short_notes_storage_bucket SET DEFAULT 'short-notes-bucket';

UPDATE public.subject_note_units
  SET short_notes_storage_bucket = 'short-notes-bucket'
  WHERE short_notes_storage_path IS NULL;

ALTER TABLE public.subject_video_paths
  ALTER COLUMN ppt_storage_bucket SET DEFAULT 'teacher-ppt-bucket';

UPDATE public.subject_video_paths
  SET ppt_storage_bucket = 'teacher-ppt-bucket'
  WHERE ppt_storage_path IS NULL;

CREATE TABLE IF NOT EXISTS public.subject_pyqs (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_id      uuid        NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  semester_number smallint    NOT NULL CHECK (semester_number BETWEEN 1 AND 8),
  exam_year       integer     NOT NULL CHECK (exam_year BETWEEN 2000 AND 2100),
  title           text        NOT NULL,
  storage_bucket  text        NOT NULL DEFAULT 'pyq-bucket',
  storage_path    text,
  page_count      integer     CHECK (page_count IS NULL OR page_count >= 1),
  size_bytes      bigint      CHECK (size_bytes IS NULL OR size_bytes >= 0),
  is_active       boolean     NOT NULL DEFAULT true,
  sort_order      integer     NOT NULL DEFAULT 0,
  updated_by      uuid        REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT subject_pyqs_subject_year_unique UNIQUE (subject_id, exam_year)
);

CREATE INDEX IF NOT EXISTS idx_subject_pyqs_subject_active
  ON public.subject_pyqs (subject_id, exam_year DESC)
  WHERE is_active = true AND storage_path IS NOT NULL;

ALTER TABLE public.subject_pyqs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.subject_pyqs FROM PUBLIC;
REVOKE ALL ON TABLE public.subject_pyqs FROM anon;
REVOKE ALL ON TABLE public.subject_pyqs FROM authenticated;

COMMIT;
