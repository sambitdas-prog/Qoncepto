-- =============================================================================
-- Qoncepto Migration: Separate Notes/Short-Notes Units & Topic Video/PPT Paths
-- =============================================================================
-- 1. Extends `public.subject_note_units` with Short Notes PDF columns
--    (`short_notes_storage_bucket`, `short_notes_storage_path`,
--    `short_notes_page_count`, `short_notes_size_bytes`) and locks down RLS
--    to server-only `service_role` reads.
-- 2. Creates `public.subject_video_paths` for topic-wise Video Lectures and
--    synced Teacher PPT PDFs under strict Zero-Trust RLS lockdown.
-- 3. Drops the cascade FK from `video_watch_logs.video_id` (preserving faculty
--    watch-hour history permanently), repoints `topic_video_durations` and
--    `batch_update_broadcasts` to `public.subject_video_paths`, permanently
--    clears old units/topics, and drops legacy `public.subject_note_topics`.
-- 4. Adds `UNIQUE (subject_id, unit_number)` on `public.subject_note_units`.
-- 5. Updates `log_watch_heartbeat`, `toggle_resource_completion`, and live
--    broadcast triggers to target `subject_note_units` (notes + short_notes)
--    and `subject_video_paths` (video + ppt).
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. Extend `public.subject_note_units` for Chapter Notes + Short Notes PDFs
-- -----------------------------------------------------------------------------
ALTER TABLE public.subject_note_units
  ADD COLUMN IF NOT EXISTS short_notes_storage_bucket text    NOT NULL DEFAULT 'notes-bucket',
  ADD COLUMN IF NOT EXISTS short_notes_storage_path   text,
  ADD COLUMN IF NOT EXISTS short_notes_page_count     integer,
  ADD COLUMN IF NOT EXISTS short_notes_size_bytes     bigint;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'subject_note_units_short_notes_page_count_check'
  ) THEN
    ALTER TABLE public.subject_note_units
      ADD CONSTRAINT subject_note_units_short_notes_page_count_check
      CHECK (short_notes_page_count IS NULL OR short_notes_page_count >= 1);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'subject_note_units_short_notes_size_bytes_check'
  ) THEN
    ALTER TABLE public.subject_note_units
      ADD CONSTRAINT subject_note_units_short_notes_size_bytes_check
      CHECK (short_notes_size_bytes IS NULL OR short_notes_size_bytes >= 0);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_subject_note_units_subject_active
  ON public.subject_note_units (subject_id, sort_order, unit_number)
  WHERE is_active = true;

-- Enforce Zero-Trust RLS lockdown (all reads flow through server-only admin DAL)
ALTER TABLE public.subject_note_units ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.subject_note_units FROM PUBLIC;
REVOKE ALL ON TABLE public.subject_note_units FROM anon;
REVOKE ALL ON TABLE public.subject_note_units FROM authenticated;

DO $$
DECLARE
  pol record;
BEGIN
  FOR pol IN
    SELECT policyname
    FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'subject_note_units'
  LOOP
    EXECUTE format(
      'DROP POLICY IF EXISTS %I ON public.subject_note_units',
      pol.policyname
    );
  END LOOP;
END $$;

-- -----------------------------------------------------------------------------
-- 2. Create `public.subject_video_paths` (Topic-Wise Videos + Teacher PPTs)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.subject_video_paths (
  id                     uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_id             uuid        NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  note_unit_id           uuid        NOT NULL REFERENCES public.subject_note_units(id) ON DELETE CASCADE,
  semester_number        smallint    NOT NULL CHECK (semester_number BETWEEN 1 AND 8),
  topic_number           text        NOT NULL,
  title                  text        NOT NULL,
  summary                text,
  is_important           boolean     NOT NULL DEFAULT false,
  sort_order             integer     NOT NULL DEFAULT 0,
  start_page             integer     CHECK (start_page IS NULL OR start_page >= 1),
  visibility             text        NOT NULL DEFAULT 'published'
                                     CHECK (visibility IN ('draft', 'published', 'archived')),
  is_active              boolean     NOT NULL DEFAULT true,
  video_storage_bucket   text        NOT NULL DEFAULT 'videos-bucket',
  video_storage_path     text,
  video_title            text,
  video_description      text,
  video_thumbnail_url    text,
  video_status           text        NOT NULL DEFAULT 'none'
                                     CHECK (video_status IN ('none', 'uploading', 'ready', 'failed')),
  video_version          integer     NOT NULL DEFAULT 1 CHECK (video_version >= 1),
  video_resolutions      text[]      NOT NULL DEFAULT '{}'::text[],
  video_chapters         jsonb       NOT NULL DEFAULT '[]'::jsonb
                                     CHECK (jsonb_typeof(video_chapters) = 'array'),
  ppt_storage_bucket     text        NOT NULL DEFAULT 'notes-bucket',
  ppt_storage_path       text,
  ppt_title              text,
  ppt_page_count         integer     CHECK (ppt_page_count IS NULL OR ppt_page_count >= 1),
  ppt_size_bytes         bigint      CHECK (ppt_size_bytes IS NULL OR ppt_size_bytes >= 0),
  ppt_status             text        NOT NULL DEFAULT 'none'
                                     CHECK (ppt_status IN ('none', 'uploading', 'ready', 'failed')),
  updated_by             uuid        REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at             timestamptz NOT NULL DEFAULT now(),
  updated_at             timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT subject_video_paths_unit_topic_unique UNIQUE (note_unit_id, topic_number)
);

CREATE INDEX IF NOT EXISTS idx_subject_video_paths_partition
  ON public.subject_video_paths (semester_number, subject_id, note_unit_id, sort_order)
  WHERE is_active = true;

CREATE INDEX IF NOT EXISTS idx_subject_video_paths_unit_published
  ON public.subject_video_paths (note_unit_id, sort_order)
  WHERE is_active = true AND visibility = 'published';

CREATE INDEX IF NOT EXISTS idx_subject_video_paths_video_ready
  ON public.subject_video_paths (subject_id, note_unit_id)
  WHERE is_active = true AND visibility = 'published' AND video_status = 'ready' AND video_storage_path IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_subject_video_paths_ppt_ready
  ON public.subject_video_paths (subject_id, note_unit_id)
  WHERE is_active = true AND visibility = 'published' AND ppt_status = 'ready' AND ppt_storage_path IS NOT NULL;

-- Zero-Trust RLS lockdown on `subject_video_paths`
ALTER TABLE public.subject_video_paths ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.subject_video_paths FROM PUBLIC;
REVOKE ALL ON TABLE public.subject_video_paths FROM anon;
REVOKE ALL ON TABLE public.subject_video_paths FROM authenticated;

-- -----------------------------------------------------------------------------
-- 3. Repoint FKs, Permanently Clear Old Units/Topics, & Drop Legacy Table
-- -----------------------------------------------------------------------------
-- Preserve historical watch-hour records even when videos/topics are restructured
ALTER TABLE public.video_watch_logs
  DROP CONSTRAINT IF EXISTS video_watch_logs_video_id_fkey;

ALTER TABLE public.topic_video_durations
  DROP CONSTRAINT IF EXISTS topic_video_durations_topic_id_fkey;
DELETE FROM public.topic_video_durations;
ALTER TABLE public.topic_video_durations
  ADD CONSTRAINT topic_video_durations_topic_id_fkey
  FOREIGN KEY (topic_id) REFERENCES public.subject_video_paths(id) ON DELETE CASCADE;

ALTER TABLE public.batch_update_broadcasts
  DROP CONSTRAINT IF EXISTS batch_update_broadcasts_topic_id_fkey;
UPDATE public.batch_update_broadcasts SET topic_id = NULL WHERE topic_id IS NOT NULL;
ALTER TABLE public.batch_update_broadcasts
  ADD CONSTRAINT batch_update_broadcasts_topic_id_fkey
  FOREIGN KEY (topic_id) REFERENCES public.subject_video_paths(id) ON DELETE SET NULL;

-- Remove old trigger & legacy topic table + old unit rows
DO $$
BEGIN
  IF to_regclass('public.subject_note_topics') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_broadcast_topic_video_upload ON public.subject_note_topics;
    DELETE FROM public.subject_note_topics;
  END IF;
END $$;

DELETE FROM public.subject_note_units;
DROP TABLE IF EXISTS public.subject_note_topics;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'subject_note_units_subject_unit_unique'
  ) THEN
    ALTER TABLE public.subject_note_units
      ADD CONSTRAINT subject_note_units_subject_unit_unique
      UNIQUE (subject_id, unit_number);
  END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 4. Update `log_watch_heartbeat(p_video_id)` to read `subject_video_paths`
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.log_watch_heartbeat(p_video_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  c_heartbeat_seconds   CONSTANT integer := 30;
  c_min_gap_seconds     CONSTANT integer := 25;
  c_unknown_cap_seconds CONSTANT integer := 14400;

  v_uid        uuid;
  v_subject_id uuid;
  v_duration   integer;
  v_enrolled   boolean;
  v_cap        integer;
  v_last_beat  timestamptz;
  v_credit     integer;
  v_new_total  integer;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized watch heartbeat' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM auth.users u
    WHERE u.id = v_uid
      AND COALESCE(u.is_anonymous, false) = false
      AND (u.email_confirmed_at IS NOT NULL OR u.phone_confirmed_at IS NOT NULL)
  ) THEN
    RAISE EXCEPTION 'Verified student account required' USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(t.subject_id, u.subject_id), d.duration_seconds
    INTO v_subject_id, v_duration
  FROM public.subject_video_paths t
  LEFT JOIN public.subject_note_units    u ON u.id = t.note_unit_id
  LEFT JOIN public.topic_video_durations d ON d.topic_id = t.id
  WHERE t.id = p_video_id
    AND t.is_active = true
    AND t.video_storage_path IS NOT NULL;

  IF NOT FOUND OR v_subject_id IS NULL THEN
    RAISE EXCEPTION 'Unknown or inactive video' USING ERRCODE = 'P0002';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.student_profiles sp
    JOIN public.semesters s                    ON s.id = sp.semester_id AND s.is_active = true
    JOIN public.college_courses cc             ON cc.id = s.college_course_id AND cc.is_active = true
    JOIN public.colleges col                   ON col.id = cc.college_id AND col.is_active = true
    JOIN public.college_course_departments ccd ON ccd.id = sp.college_course_department_id AND ccd.is_active = true
    JOIN public.curriculum_subjects cs         ON cs.university_id = col.university_id
                                              AND cs.course_id = cc.course_id
                                              AND cs.semester_number = s.semester_number
                                              AND cs.subject_id = v_subject_id
                                              AND cs.is_active = true
                                              AND (cs.department_id IS NULL OR cs.department_id = ccd.department_id)
    WHERE sp.user_id::text = v_uid::text
  ) INTO v_enrolled;

  IF NOT COALESCE(v_enrolled, false) THEN
    RAISE EXCEPTION 'Not enrolled in subject curriculum' USING ERRCODE = '42501';
  END IF;

  PERFORM pg_advisory_xact_lock(
    hashtextextended('watch_heartbeat:' || v_uid::text, 0)
  );

  SELECT max(l.updated_at)
    INTO v_last_beat
  FROM public.video_watch_logs l
  WHERE l.user_id = v_uid
    AND l.log_date >= CURRENT_DATE - 1;

  IF v_last_beat IS NOT NULL
     AND v_last_beat > now() - make_interval(secs => c_min_gap_seconds) THEN
    SELECT l.seconds_watched
      INTO v_new_total
    FROM public.video_watch_logs l
    WHERE l.user_id = v_uid
      AND l.video_id = p_video_id
      AND l.log_date = CURRENT_DATE;
    RETURN COALESCE(v_new_total, 0);
  END IF;

  v_credit := CASE
    WHEN v_last_beat IS NULL THEN c_heartbeat_seconds
    ELSE LEAST(
      c_heartbeat_seconds,
      GREATEST(0, floor(extract(epoch FROM now() - v_last_beat))::integer)
    )
  END;

  v_cap := CASE
    WHEN v_duration IS NOT NULL THEN GREATEST(v_duration * 2, 120)
    ELSE c_unknown_cap_seconds
  END;

  INSERT INTO public.video_watch_logs AS l (
    user_id,
    video_id,
    subject_id,
    log_date,
    seconds_watched,
    video_duration_seconds,
    updated_at
  )
  VALUES (
    v_uid,
    p_video_id,
    v_subject_id,
    CURRENT_DATE,
    LEAST(v_credit, v_cap),
    v_duration,
    now()
  )
  ON CONFLICT (user_id, video_id, log_date) DO UPDATE
  SET
    seconds_watched = CASE
      WHEN l.seconds_watched >= v_cap THEN l.seconds_watched
      ELSE LEAST(l.seconds_watched + v_credit, v_cap)
    END,
    subject_id             = EXCLUDED.subject_id,
    video_duration_seconds = COALESCE(EXCLUDED.video_duration_seconds,
                                      l.video_duration_seconds),
    updated_at             = now()
  RETURNING l.seconds_watched INTO v_new_total;

  RETURN v_new_total;
END;
$$;

REVOKE ALL ON FUNCTION public.log_watch_heartbeat(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.log_watch_heartbeat(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.log_watch_heartbeat(uuid) TO authenticated;

-- -----------------------------------------------------------------------------
-- 5. Update `toggle_resource_completion` for notes, short_notes, video, & ppt
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.toggle_resource_completion(
  p_subject_id    uuid,
  p_resource_type text,
  p_resource_id   uuid
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid           uuid;
  v_deleted_count integer;
  v_resource_ok   boolean := false;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF p_resource_type NOT IN ('video', 'notes', 'ppt', 'short_notes') THEN
    RAISE EXCEPTION 'Invalid resource type';
  END IF;

  IF p_resource_type = 'notes' THEN
    SELECT EXISTS (
      SELECT 1
      FROM public.subject_note_units u
      WHERE u.id = p_resource_id
        AND u.subject_id = p_subject_id
        AND u.is_active = true
    ) INTO v_resource_ok;

    IF NOT v_resource_ok THEN
      RAISE EXCEPTION 'Chapter notes are not available yet';
    END IF;
  ELSE
    IF NOT public.has_active_semester_batch(v_uid, p_subject_id) THEN
      RAISE EXCEPTION 'Active semester or year batch required';
    END IF;

    IF p_resource_type = 'short_notes' THEN
      SELECT EXISTS (
        SELECT 1
        FROM public.subject_note_units u
        WHERE u.id = p_resource_id
          AND u.subject_id = p_subject_id
          AND u.is_active = true
          AND u.short_notes_storage_path IS NOT NULL
          AND btrim(u.short_notes_storage_path) <> ''
      ) INTO v_resource_ok;

      IF NOT v_resource_ok THEN
        RAISE EXCEPTION 'Short notes are not published yet';
      END IF;
    ELSIF p_resource_type = 'video' THEN
      SELECT EXISTS (
        SELECT 1
        FROM public.subject_video_paths t
        WHERE t.id = p_resource_id
          AND t.subject_id = p_subject_id
          AND t.is_active = true
          AND t.visibility = 'published'
          AND t.video_status = 'ready'
          AND t.video_storage_path IS NOT NULL
          AND btrim(t.video_storage_path) <> ''
      ) INTO v_resource_ok;

      IF NOT v_resource_ok THEN
        RAISE EXCEPTION 'Video lecture is not published yet';
      END IF;
    ELSIF p_resource_type = 'ppt' THEN
      SELECT EXISTS (
        SELECT 1
        FROM public.subject_video_paths t
        WHERE t.id = p_resource_id
          AND t.subject_id = p_subject_id
          AND t.is_active = true
          AND t.visibility = 'published'
          AND t.ppt_status = 'ready'
          AND t.ppt_storage_path IS NOT NULL
          AND btrim(t.ppt_storage_path) <> ''
      ) INTO v_resource_ok;

      IF NOT v_resource_ok THEN
        RAISE EXCEPTION 'Teacher PPT is not published yet';
      END IF;
    END IF;
  END IF;

  DELETE FROM public.student_resource_progress
  WHERE user_id = v_uid
    AND resource_type = p_resource_type
    AND resource_id = p_resource_id;

  GET DIAGNOSTICS v_deleted_count = ROW_COUNT;
  IF v_deleted_count > 0 THEN
    RETURN false;
  END IF;

  INSERT INTO public.student_resource_progress (
    user_id,
    subject_id,
    resource_type,
    resource_id,
    completed_at
  )
  VALUES (
    v_uid,
    p_subject_id,
    p_resource_type,
    p_resource_id,
    now()
  )
  ON CONFLICT (user_id, resource_type, resource_id) DO NOTHING;

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.toggle_resource_completion(uuid, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.toggle_resource_completion(uuid, text, uuid) TO authenticated;

-- -----------------------------------------------------------------------------
-- 6. Update Broadcast Triggers for Notes, Short Notes, Videos, & Teacher PPTs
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

  SELECT cs.semester_number INTO v_sem
  FROM public.curriculum_subjects cs
  WHERE cs.subject_id = NEW.subject_id
  ORDER BY cs.semester_number ASC
  LIMIT 1;

  IF NEW.pdf_storage_path IS NOT NULL
     AND btrim(NEW.pdf_storage_path) <> ''
     AND (TG_OP = 'INSERT' OR OLD.pdf_storage_path IS DISTINCT FROM NEW.pdf_storage_path) THEN
    INSERT INTO public.batch_update_broadcasts (
      subject_id, semester_number, unit_number, update_type, title
    ) VALUES (
      NEW.subject_id, COALESCE(v_sem, 1), NEW.unit_number, 'notes',
      NEW.title || ' notes has been uploaded for your course'
    );
  END IF;

  IF NEW.short_notes_storage_path IS NOT NULL
     AND btrim(NEW.short_notes_storage_path) <> ''
     AND (TG_OP = 'INSERT' OR OLD.short_notes_storage_path IS DISTINCT FROM NEW.short_notes_storage_path) THEN
    INSERT INTO public.batch_update_broadcasts (
      subject_id, semester_number, unit_number, update_type, title
    ) VALUES (
      NEW.subject_id, COALESCE(v_sem, 1), NEW.unit_number, 'short_notes',
      NEW.title || ' short notes has been uploaded for your course'
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_broadcast_unit_notes_upload ON public.subject_note_units;
CREATE TRIGGER trg_broadcast_unit_notes_upload
  AFTER INSERT OR UPDATE OF pdf_storage_path, short_notes_storage_path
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
  v_subject_id  uuid;
  v_sem         smallint;
  v_label       text;
  v_ppt_label   text;
  v_video_new   boolean;
  v_ppt_new     boolean;
BEGIN
  IF NEW.is_active IS DISTINCT FROM true OR NEW.visibility IS DISTINCT FROM 'published' THEN
    RETURN NEW;
  END IF;

  v_video_new :=
    NEW.video_status = 'ready'
    AND NEW.video_storage_path IS NOT NULL
    AND btrim(NEW.video_storage_path) <> ''
    AND (
      TG_OP = 'INSERT'
      OR OLD.video_status IS DISTINCT FROM 'ready'
      OR OLD.visibility IS DISTINCT FROM 'published'
      OR OLD.video_storage_path IS DISTINCT FROM NEW.video_storage_path
    );

  v_ppt_new :=
    NEW.ppt_status = 'ready'
    AND NEW.ppt_storage_path IS NOT NULL
    AND btrim(NEW.ppt_storage_path) <> ''
    AND (
      TG_OP = 'INSERT'
      OR OLD.ppt_status IS DISTINCT FROM 'ready'
      OR OLD.visibility IS DISTINCT FROM 'published'
      OR OLD.ppt_storage_path IS DISTINCT FROM NEW.ppt_storage_path
    );

  IF NOT v_video_new AND NOT v_ppt_new THEN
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

  IF v_video_new THEN
    v_label := COALESCE(NULLIF(btrim(NEW.video_title), ''), NEW.title);
    INSERT INTO public.batch_update_broadcasts (
      subject_id, semester_number, unit_number, topic_id, update_type, title
    ) VALUES (
      v_subject_id, COALESCE(v_sem, 1), v_unit_number, NEW.id, 'video',
      v_label || ' lecture has been uploaded for your course'
    );
  END IF;

  IF v_ppt_new THEN
    v_ppt_label := COALESCE(NULLIF(btrim(NEW.ppt_title), ''), NEW.title);
    INSERT INTO public.batch_update_broadcasts (
      subject_id, semester_number, unit_number, topic_id, update_type, title
    ) VALUES (
      v_subject_id, COALESCE(v_sem, 1), v_unit_number, NEW.id, 'ppt',
      v_ppt_label || ' slides (PPT) have been uploaded for your course'
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_broadcast_topic_video_upload ON public.subject_video_paths;
CREATE TRIGGER trg_broadcast_topic_video_upload
  AFTER INSERT OR UPDATE OF video_status, video_storage_path, ppt_status, ppt_storage_path, visibility
  ON public.subject_video_paths
  FOR EACH ROW
  EXECUTE FUNCTION public.broadcast_topic_video_upload();

REVOKE ALL ON FUNCTION public.broadcast_unit_notes_upload() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.broadcast_topic_video_upload() FROM PUBLIC, anon, authenticated;

COMMIT;
