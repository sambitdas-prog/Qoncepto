-- =============================================================================
-- Qoncepto Migration: Studio Admin/Ingestion Schema, Unit PDF & Topic Cleanup
-- =============================================================================
-- Self-contained, idempotent migration safe to run directly in Supabase SQL
-- Editor even if `20261116` or `20261204` were not previously applied:
--   1. Drops legacy note-block tables and obsolete per-topic PDF columns from
--      `public.subject_note_topics`.
--   2. Ensures combined Chapter/Unit PDF columns (`pdf_storage_bucket`,
--      `pdf_storage_path`, `pdf_page_count`, `pdf_size_bytes`, `updated_at`)
--      exist on `public.subject_note_units`.
--   3. Ensures partition keys (`subject_id`, `semester_number`), `start_page`,
--      `video_storage_path`, and all Qoncepto Studio publishing/ABR video
--      columns exist on `public.subject_note_topics`.
--   4. Ensures `public.topic_video_durations` and the 3 Studio tables
--      (`studio_admins`, `studio_audit_logs`, `studio_upload_sessions`) exist
--      under strict Zero-Trust RLS lockdown.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. Drop obsolete legacy tables & per-topic PDF / note-block columns
-- -----------------------------------------------------------------------------
DROP TABLE IF EXISTS public.subject_note_blocks CASCADE;
DROP TABLE IF EXISTS public.semester_subjects CASCADE;

ALTER TABLE public.subject_note_units
  DROP COLUMN IF EXISTS notes;

ALTER TABLE public.subject_note_topics
  DROP COLUMN IF EXISTS pdf_storage_bucket,
  DROP COLUMN IF EXISTS pdf_storage_path,
  DROP COLUMN IF EXISTS pdf_page_count,
  DROP COLUMN IF EXISTS pdf_size_bytes,
  DROP COLUMN IF EXISTS is_pdf_downloadable,
  DROP COLUMN IF EXISTS compiled_notes;

-- -----------------------------------------------------------------------------
-- 2. Ensure combined Chapter/Unit PDF columns on `public.subject_note_units`
-- -----------------------------------------------------------------------------
ALTER TABLE public.subject_note_units
  ADD COLUMN IF NOT EXISTS pdf_storage_bucket text        NOT NULL DEFAULT 'notes-bucket',
  ADD COLUMN IF NOT EXISTS pdf_storage_path   text,
  ADD COLUMN IF NOT EXISTS pdf_page_count     integer,
  ADD COLUMN IF NOT EXISTS pdf_size_bytes     bigint,
  ADD COLUMN IF NOT EXISTS updated_at         timestamptz NOT NULL DEFAULT now();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'subject_note_units_pdf_size_bytes_check'
  ) THEN
    ALTER TABLE public.subject_note_units
      ADD CONSTRAINT subject_note_units_pdf_size_bytes_check
      CHECK (pdf_size_bytes IS NULL OR pdf_size_bytes >= 0);
  END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 3. Ensure partition, `start_page`, & Studio video columns on `subject_note_topics`
-- -----------------------------------------------------------------------------
ALTER TABLE public.subject_note_topics
  ADD COLUMN IF NOT EXISTS semester_number      smallint,
  ADD COLUMN IF NOT EXISTS subject_id           uuid        REFERENCES public.subjects(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS start_page           integer,
  ADD COLUMN IF NOT EXISTS visibility           text        NOT NULL DEFAULT 'published',
  ADD COLUMN IF NOT EXISTS video_storage_bucket text        NOT NULL DEFAULT 'videos-bucket',
  ADD COLUMN IF NOT EXISTS video_storage_path   text,
  ADD COLUMN IF NOT EXISTS video_title          text,
  ADD COLUMN IF NOT EXISTS video_description    text,
  ADD COLUMN IF NOT EXISTS video_thumbnail_url  text,
  ADD COLUMN IF NOT EXISTS video_status         text        NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS video_version        integer     NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS video_resolutions    text[]      NOT NULL DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS video_chapters       jsonb       NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS updated_by           uuid        REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS updated_at           timestamptz NOT NULL DEFAULT now();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'subject_note_topics_start_page_check'
  ) THEN
    ALTER TABLE public.subject_note_topics
      ADD CONSTRAINT subject_note_topics_start_page_check
      CHECK (start_page IS NULL OR start_page >= 1);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'subject_note_topics_visibility_check'
  ) THEN
    ALTER TABLE public.subject_note_topics
      ADD CONSTRAINT subject_note_topics_visibility_check
      CHECK (visibility IN ('draft', 'published', 'archived'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'subject_note_topics_video_status_check'
  ) THEN
    ALTER TABLE public.subject_note_topics
      ADD CONSTRAINT subject_note_topics_video_status_check
      CHECK (video_status IN ('none', 'uploading', 'ready', 'failed'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'subject_note_topics_video_version_check'
  ) THEN
    ALTER TABLE public.subject_note_topics
      ADD CONSTRAINT subject_note_topics_video_version_check
      CHECK (video_version >= 1);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'subject_note_topics_video_chapters_array_check'
  ) THEN
    ALTER TABLE public.subject_note_topics
      ADD CONSTRAINT subject_note_topics_video_chapters_array_check
      CHECK (jsonb_typeof(video_chapters) = 'array');
  END IF;
END $$;

-- Backfill `subject_id` and `semester_number` on existing topics where missing
UPDATE public.subject_note_topics t
SET
  subject_id = u.subject_id,
  semester_number = COALESCE(
    (
      SELECT cs.semester_number
      FROM public.curriculum_subjects cs
      WHERE cs.subject_id = u.subject_id
      LIMIT 1
    ),
    1
  )
FROM public.subject_note_units u
WHERE t.note_unit_id = u.id
  AND (t.subject_id IS NULL OR t.semester_number IS NULL);

-- Backfill `video_status = 'ready'` for any existing topic that already has a video path
UPDATE public.subject_note_topics
SET video_status = 'ready'
WHERE video_status = 'none'
  AND video_storage_path IS NOT NULL
  AND btrim(video_storage_path) <> '';

CREATE INDEX IF NOT EXISTS idx_subject_note_topics_partition
  ON public.subject_note_topics (semester_number, subject_id, note_unit_id, sort_order)
  WHERE is_active = true;

CREATE INDEX IF NOT EXISTS idx_subject_note_topics_unit_start_page
  ON public.subject_note_topics (note_unit_id, start_page)
  WHERE is_active = true AND start_page IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_subject_note_topics_unit_published
  ON public.subject_note_topics (note_unit_id, sort_order)
  WHERE is_active = true AND visibility = 'published';

-- -----------------------------------------------------------------------------
-- 4. Ensure `topic_video_durations` & Studio RBAC / Audit / Upload Tables
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.topic_video_durations (
  topic_id         uuid        PRIMARY KEY REFERENCES public.subject_note_topics(id) ON DELETE CASCADE,
  duration_seconds integer     NOT NULL CHECK (duration_seconds > 0 AND duration_seconds <= 43200),
  source           text        NOT NULL DEFAULT 'r2_hls_manifest',
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.studio_admins (
  user_id       uuid        PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email         text        NOT NULL UNIQUE,
  full_name     text        NOT NULL,
  role          text        NOT NULL CHECK (role IN ('super_admin', 'editor', 'reviewer')),
  is_active     boolean     NOT NULL DEFAULT true,
  invited_by    uuid        REFERENCES auth.users(id) ON DELETE SET NULL,
  last_login_at timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.studio_audit_logs (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id uuid        REFERENCES auth.users(id) ON DELETE SET NULL,
  actor_email   text        NOT NULL,
  action        text        NOT NULL,
  entity_type   text        NOT NULL,
  entity_id     uuid,
  metadata      jsonb       NOT NULL DEFAULT '{}'::jsonb,
  ip_address    text,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_studio_audit_logs_created_at
  ON public.studio_audit_logs (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_studio_audit_logs_entity
  ON public.studio_audit_logs (entity_type, entity_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.studio_upload_sessions (
  id                  uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type         text        NOT NULL CHECK (entity_type IN ('topic_video', 'unit_pdf', 'thumbnail')),
  entity_id           uuid        NOT NULL,
  r2_bucket           text        NOT NULL CHECK (r2_bucket IN ('videos-bucket', 'notes-bucket', 'qoncepto-public-assets')),
  r2_prefix           text        NOT NULL,
  status              text        NOT NULL CHECK (status IN ('initiated', 'uploading', 'committed', 'aborted', 'cleaned')),
  expected_file_count integer     CHECK (expected_file_count IS NULL OR expected_file_count >= 1),
  total_bytes         bigint      CHECK (total_bytes IS NULL OR total_bytes >= 0),
  created_by          uuid        REFERENCES auth.users(id) ON DELETE SET NULL,
  expires_at          timestamptz NOT NULL,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_studio_upload_sessions_orphan_scan
  ON public.studio_upload_sessions (status, created_at)
  WHERE status IN ('initiated', 'uploading', 'aborted');

-- -----------------------------------------------------------------------------
-- 5. Enforce Zero-Trust RLS Lockdown on Server-Only Tables
-- -----------------------------------------------------------------------------
DO $$
DECLARE
  tbl text;
  locked_tables text[] := ARRAY[
    'topic_video_durations',
    'studio_admins',
    'studio_audit_logs',
    'studio_upload_sessions'
  ];
BEGIN
  FOREACH tbl IN ARRAY locked_tables LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC', tbl);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM anon', tbl);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM authenticated', tbl);
  END LOOP;
END $$;

COMMIT;
