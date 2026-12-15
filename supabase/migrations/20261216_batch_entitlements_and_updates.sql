-- =============================================================================
-- Qoncepto Migration: Purchased Batch Entitlements & Real-Time Updates Feed
-- =============================================================================
-- Idempotent, Zero-Trust migration:
--   1. Creates `public.user_entitlements` to track active purchased semester /
--      year / subject batches per student (read-only for owner, server-written).
--   2. Creates `public.batch_update_broadcasts` to broadcast real-time upload
--      notifications (chapter notes, video lectures, PPTs, short notes).
--   3. Enforces strict RLS on `batch_update_broadcasts` so ONLY students with
--      an active purchased entitlement covering that semester/subject can read
--      or receive Realtime events (free-notes-only accounts receive 0 events).
--   4. Attaches automatic triggers on `subject_note_units` (PDF notes upload)
--      and `subject_note_topics` (video lecture published) to broadcast live.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. Purchased Batch Entitlements (`public.user_entitlements`)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_entitlements (
  id               uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          uuid        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  plan_code        text        NOT NULL,
  semester_number  smallint    CHECK (semester_number IS NULL OR (semester_number BETWEEN 1 AND 8)),
  semester_numbers smallint[]  NOT NULL DEFAULT '{}'::smallint[],
  subject_id       uuid        REFERENCES public.subjects(id) ON DELETE CASCADE,
  status           text        NOT NULL DEFAULT 'active'
                               CHECK (status IN ('active', 'expired', 'revoked')),
  starts_at        timestamptz NOT NULL DEFAULT now(),
  expires_at       timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_user_entitlements_active_user
  ON public.user_entitlements (user_id, status, expires_at)
  WHERE status = 'active';

ALTER TABLE public.user_entitlements ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.user_entitlements FROM PUBLIC;
REVOKE ALL ON TABLE public.user_entitlements FROM anon;
REVOKE ALL ON TABLE public.user_entitlements FROM authenticated;
GRANT SELECT ON TABLE public.user_entitlements TO authenticated;

DROP POLICY IF EXISTS user_entitlements_select_own ON public.user_entitlements;
CREATE POLICY user_entitlements_select_own
  ON public.user_entitlements
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

-- -----------------------------------------------------------------------------
-- 2. Real-Time Batch Update Broadcasts (`public.batch_update_broadcasts`)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.batch_update_broadcasts (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_id      uuid        NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  semester_number smallint    NOT NULL CHECK (semester_number BETWEEN 1 AND 8),
  unit_number     integer,
  topic_id        uuid        REFERENCES public.subject_note_topics(id) ON DELETE SET NULL,
  update_type     text        NOT NULL CHECK (update_type IN ('notes', 'video', 'ppt', 'short_notes', 'announcement')),
  title           text        NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_batch_update_broadcasts_feed
  ON public.batch_update_broadcasts (semester_number, subject_id, created_at DESC);

ALTER TABLE public.batch_update_broadcasts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.batch_update_broadcasts FROM PUBLIC;
REVOKE ALL ON TABLE public.batch_update_broadcasts FROM anon;
REVOKE ALL ON TABLE public.batch_update_broadcasts FROM authenticated;
GRANT SELECT ON TABLE public.batch_update_broadcasts TO authenticated;

-- Strict Zero-Trust Policy: Only students with an active purchased batch
-- covering this semester or subject receive broadcasts via REST or Realtime.
DROP POLICY IF EXISTS batch_update_broadcasts_select_purchased ON public.batch_update_broadcasts;
CREATE POLICY batch_update_broadcasts_select_purchased
  ON public.batch_update_broadcasts
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.user_entitlements e
      WHERE e.user_id = auth.uid()
        AND e.status = 'active'
        AND e.starts_at <= now()
        AND (e.expires_at IS NULL OR e.expires_at > now())
        AND (
          e.semester_number = batch_update_broadcasts.semester_number
          OR batch_update_broadcasts.semester_number = ANY(e.semester_numbers)
          OR e.subject_id = batch_update_broadcasts.subject_id
        )
    )
  );

-- -----------------------------------------------------------------------------
-- 3. Automatic Triggers: Studio Notes PDF & Video Lecture Uploads -> Broadcast
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.broadcast_unit_notes_upload()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sem smallint;
BEGIN
  IF NEW.is_active IS DISTINCT FROM true THEN
    RETURN NEW;
  END IF;

  IF NEW.pdf_storage_path IS NULL OR btrim(NEW.pdf_storage_path) = '' THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.pdf_storage_path IS NOT DISTINCT FROM NEW.pdf_storage_path THEN
    RETURN NEW;
  END IF;

  SELECT cs.semester_number INTO v_sem
  FROM public.curriculum_subjects cs
  WHERE cs.subject_id = NEW.subject_id
  ORDER BY cs.semester_number ASC
  LIMIT 1;

  INSERT INTO public.batch_update_broadcasts (
    subject_id,
    semester_number,
    unit_number,
    update_type,
    title
  ) VALUES (
    NEW.subject_id,
    COALESCE(v_sem, 1),
    NEW.unit_number,
    'notes',
    NEW.title || ' notes has been uploaded for your course'
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_broadcast_unit_notes_upload ON public.subject_note_units;
CREATE TRIGGER trg_broadcast_unit_notes_upload
  AFTER INSERT OR UPDATE OF pdf_storage_path
  ON public.subject_note_units
  FOR EACH ROW
  EXECUTE FUNCTION public.broadcast_unit_notes_upload();

CREATE OR REPLACE FUNCTION public.broadcast_topic_video_upload()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_unit_number integer;
  v_subject_id uuid;
  v_sem smallint;
  v_label text;
BEGIN
  IF NEW.is_active IS DISTINCT FROM true
     OR NEW.visibility IS DISTINCT FROM 'published'
     OR NEW.video_status IS DISTINCT FROM 'ready'
     OR NEW.video_storage_path IS NULL
     OR btrim(NEW.video_storage_path) = '' THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE'
     AND OLD.video_status = 'ready'
     AND OLD.visibility = 'published'
     AND OLD.video_storage_path IS NOT DISTINCT FROM NEW.video_storage_path THEN
    RETURN NEW;
  END IF;

  SELECT u.unit_number, u.subject_id
  INTO v_unit_number, v_subject_id
  FROM public.subject_note_units u
  WHERE u.id = NEW.note_unit_id;

  v_subject_id := COALESCE(NEW.subject_id, v_subject_id);
  IF v_subject_id IS NULL THEN
    RETURN NEW;
  END IF;

  v_sem := NEW.semester_number;
  IF v_sem IS NULL THEN
    SELECT cs.semester_number INTO v_sem
    FROM public.curriculum_subjects cs
    WHERE cs.subject_id = v_subject_id
    ORDER BY cs.semester_number ASC
    LIMIT 1;
  END IF;

  v_label := COALESCE(NULLIF(btrim(NEW.video_title), ''), NEW.title);

  INSERT INTO public.batch_update_broadcasts (
    subject_id,
    semester_number,
    unit_number,
    topic_id,
    update_type,
    title
  ) VALUES (
    v_subject_id,
    COALESCE(v_sem, 1),
    v_unit_number,
    NEW.id,
    'video',
    v_label || ' lecture has been uploaded for your course'
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_broadcast_topic_video_upload ON public.subject_note_topics;
CREATE TRIGGER trg_broadcast_topic_video_upload
  AFTER INSERT OR UPDATE OF video_status, video_storage_path, visibility
  ON public.subject_note_topics
  FOR EACH ROW
  EXECUTE FUNCTION public.broadcast_topic_video_upload();

-- -----------------------------------------------------------------------------
-- 4. Enable Supabase Realtime Publication on `batch_update_broadcasts`
-- -----------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (
       SELECT 1
       FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime'
         AND schemaname = 'public'
         AND tablename = 'batch_update_broadcasts'
     ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.batch_update_broadcasts;
  END IF;
END $$;

COMMIT;
