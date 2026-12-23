-- =============================================================================
-- Qoncepto Migration: Multi-Part Topic Video Lectures & Per-Part Teacher PPTs
-- =============================================================================
-- Enables 1 topic in `public.subject_video_paths` to hold multiple ordered
-- lecture parts (e.g., Part 1, Part 2, Part 3 of 90 mins each) in
-- `public.topic_video_parts`, where EACH part has its own:
--   - 6-second ABR HLS stream in `videos-bucket` (`.../topic_<X_Y>_<slug>/part_<K>/v<V>/`)
--   - Paired Teacher PPT PDF in `teacher-ppt-bucket` (`.../topic_<X_Y>_<slug>/part_<K>/slides.pdf`)
--   - Custom title, description, thumbnail, chapters, duration, & visibility
--
-- Also updates:
--   1. `studio_upload_sessions` CHECK constraints for all 6 live R2 buckets & entity types.
--   2. `topic_video_durations` to support both `topic_video_parts.id` and `subject_video_paths.id`.
--   3. `log_watch_heartbeat(p_video_id)` & `toggle_resource_completion(...)` to resolve
--      `topic_video_parts` first (with backward-compatible fallback to `subject_video_paths`).
--   4. Live student broadcast trigger `trg_broadcast_topic_video_part_upload`.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. Create `public.topic_video_parts` (1 Topic -> N Video Parts + 1 PPT/Part)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.topic_video_parts (
  id                   uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  topic_id             uuid        NOT NULL REFERENCES public.subject_video_paths(id) ON DELETE CASCADE,
  subject_id           uuid        NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  note_unit_id         uuid        NOT NULL REFERENCES public.subject_note_units(id) ON DELETE CASCADE,
  semester_number      smallint    NOT NULL CHECK (semester_number BETWEEN 1 AND 8),
  part_number          smallint    NOT NULL CHECK (part_number >= 1),
  sort_order           integer     NOT NULL DEFAULT 0,
  title                text        NOT NULL,
  description          text,
  thumbnail_url        text,
  visibility           text        NOT NULL DEFAULT 'draft'
                                   CHECK (visibility IN ('draft', 'published', 'archived')),
  is_active            boolean     NOT NULL DEFAULT true,
  video_storage_bucket text        NOT NULL DEFAULT 'videos-bucket',
  video_storage_path   text,
  video_status         text        NOT NULL DEFAULT 'none'
                                   CHECK (video_status IN ('none', 'uploading', 'ready', 'failed')),
  video_version        integer     NOT NULL DEFAULT 1 CHECK (video_version >= 1),
  video_resolutions    text[]      NOT NULL DEFAULT '{}'::text[],
  video_chapters       jsonb       NOT NULL DEFAULT '[]'::jsonb
                                   CHECK (jsonb_typeof(video_chapters) = 'array'),
  duration_seconds     integer     CHECK (duration_seconds IS NULL OR (duration_seconds > 0 AND duration_seconds <= 43200)),
  ppt_storage_bucket   text        NOT NULL DEFAULT 'teacher-ppt-bucket',
  ppt_storage_path     text,
  ppt_title            text,
  ppt_page_count       integer     CHECK (ppt_page_count IS NULL OR ppt_page_count >= 1),
  ppt_size_bytes       bigint      CHECK (ppt_size_bytes IS NULL OR ppt_size_bytes >= 0),
  ppt_status           text        NOT NULL DEFAULT 'none'
                                   CHECK (ppt_status IN ('none', 'uploading', 'ready', 'failed')),
  updated_by           uuid        REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT topic_video_parts_topic_part_unique UNIQUE (topic_id, part_number)
);

CREATE INDEX IF NOT EXISTS idx_topic_video_parts_topic_published
  ON public.topic_video_parts (topic_id, sort_order, part_number)
  WHERE is_active = true AND visibility = 'published';

CREATE INDEX IF NOT EXISTS idx_topic_video_parts_unit_published
  ON public.topic_video_parts (note_unit_id, sort_order, part_number)
  WHERE is_active = true AND visibility = 'published';

CREATE INDEX IF NOT EXISTS idx_topic_video_parts_subject_ready
  ON public.topic_video_parts (subject_id, note_unit_id)
  WHERE is_active = true AND visibility = 'published'
    AND (
      (video_status = 'ready' AND video_storage_path IS NOT NULL)
      OR (ppt_status = 'ready' AND ppt_storage_path IS NOT NULL)
    );

-- Zero-Trust RLS lockdown (server-only `service_role` DAL access)
ALTER TABLE public.topic_video_parts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.topic_video_parts FROM PUBLIC;
REVOKE ALL ON TABLE public.topic_video_parts FROM anon;
REVOKE ALL ON TABLE public.topic_video_parts FROM authenticated;

-- -----------------------------------------------------------------------------
-- 2. Expand `studio_upload_sessions` to cover all 6 R2 buckets & entity types
-- -----------------------------------------------------------------------------
ALTER TABLE public.studio_upload_sessions
  DROP CONSTRAINT IF EXISTS studio_upload_sessions_entity_type_check,
  DROP CONSTRAINT IF EXISTS studio_upload_sessions_r2_bucket_check;

ALTER TABLE public.studio_upload_sessions
  ADD CONSTRAINT studio_upload_sessions_entity_type_check
  CHECK (
    entity_type IN (
      'topic_video',
      'topic_video_part',
      'teacher_ppt',
      'unit_pdf',
      'short_notes',
      'subject_pyq',
      'thumbnail'
    )
  ),
  ADD CONSTRAINT studio_upload_sessions_r2_bucket_check
  CHECK (
    r2_bucket IN (
      'videos-bucket',
      'teacher-ppt-bucket',
      'notes-bucket',
      'short-notes-bucket',
      'pyq-bucket',
      'qoncepto-public-assets'
    )
  );

-- Allow `topic_video_durations.topic_id` to hold either a `topic_video_parts.id`
-- or a legacy `subject_video_paths.id` (matching `video_watch_logs.video_id`)
ALTER TABLE public.topic_video_durations
  DROP CONSTRAINT IF EXISTS topic_video_durations_topic_id_fkey;

-- -----------------------------------------------------------------------------
-- 3. Update `log_watch_heartbeat(p_video_id)` for Multi-Part Video Lectures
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

  -- Primary lookup: multi-part lecture in `public.topic_video_parts`
  SELECT
    COALESCE(p.subject_id, u.subject_id),
    COALESCE(p.duration_seconds, d.duration_seconds)
  INTO v_subject_id, v_duration
  FROM public.topic_video_parts p
  LEFT JOIN public.subject_note_units    u ON u.id = p.note_unit_id
  LEFT JOIN public.topic_video_durations d ON d.topic_id = p.id
  WHERE p.id = p_video_id
    AND p.is_active = true
    AND p.visibility = 'published'
    AND p.video_storage_path IS NOT NULL
    AND btrim(p.video_storage_path) <> '';

  -- Backward-compatible fallback: single-video row in `public.subject_video_paths`
  IF NOT FOUND OR v_subject_id IS NULL THEN
    SELECT COALESCE(t.subject_id, u.subject_id), d.duration_seconds
      INTO v_subject_id, v_duration
    FROM public.subject_video_paths t
    LEFT JOIN public.subject_note_units    u ON u.id = t.note_unit_id
    LEFT JOIN public.topic_video_durations d ON d.topic_id = t.id
    WHERE t.id = p_video_id
      AND t.is_active = true
      AND t.visibility = 'published'
      AND t.video_storage_path IS NOT NULL
      AND btrim(t.video_storage_path) <> '';
  END IF;

  IF v_subject_id IS NULL THEN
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

REVOKE ALL ON FUNCTION public.log_watch_heartbeat(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.log_watch_heartbeat(uuid) TO authenticated;

-- -----------------------------------------------------------------------------
-- 4. Update `toggle_resource_completion` for Multi-Part Videos & Per-Part PPTs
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
      SELECT (
        EXISTS (
          SELECT 1
          FROM public.topic_video_parts p
          WHERE p.id = p_resource_id
            AND p.subject_id = p_subject_id
            AND p.is_active = true
            AND p.visibility = 'published'
            AND p.video_status = 'ready'
            AND p.video_storage_path IS NOT NULL
            AND btrim(p.video_storage_path) <> ''
        )
        OR EXISTS (
          SELECT 1
          FROM public.subject_video_paths t
          WHERE t.id = p_resource_id
            AND t.subject_id = p_subject_id
            AND t.is_active = true
            AND t.visibility = 'published'
            AND t.video_status = 'ready'
            AND t.video_storage_path IS NOT NULL
            AND btrim(t.video_storage_path) <> ''
        )
      ) INTO v_resource_ok;

      IF NOT v_resource_ok THEN
        RAISE EXCEPTION 'Video lecture is not published yet';
      END IF;
    ELSIF p_resource_type = 'ppt' THEN
      SELECT (
        EXISTS (
          SELECT 1
          FROM public.topic_video_parts p
          WHERE p.id = p_resource_id
            AND p.subject_id = p_subject_id
            AND p.is_active = true
            AND p.visibility = 'published'
            AND p.ppt_status = 'ready'
            AND p.ppt_storage_path IS NOT NULL
            AND btrim(p.ppt_storage_path) <> ''
        )
        OR EXISTS (
          SELECT 1
          FROM public.subject_video_paths t
          WHERE t.id = p_resource_id
            AND t.subject_id = p_subject_id
            AND t.is_active = true
            AND t.visibility = 'published'
            AND t.ppt_status = 'ready'
            AND t.ppt_storage_path IS NOT NULL
            AND btrim(t.ppt_storage_path) <> ''
        )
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
-- 5. Live Broadcast Trigger for Multi-Part Videos & Per-Part Teacher PPTs
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.broadcast_topic_video_part_upload()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_unit_number integer;
  v_subject_id  uuid;
  v_sem         smallint;
  v_topic_title text;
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

  SELECT t.title
    INTO v_topic_title
  FROM public.subject_video_paths t
  WHERE t.id = NEW.topic_id;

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
    v_label := COALESCE(
      NULLIF(btrim(NEW.title), ''),
      COALESCE(v_topic_title, 'Topic') || ' — Part ' || NEW.part_number
    );
    INSERT INTO public.batch_update_broadcasts (
      subject_id, semester_number, unit_number, topic_id, update_type, title
    ) VALUES (
      v_subject_id, COALESCE(v_sem, 1), v_unit_number, NEW.topic_id, 'video',
      v_label || ' lecture has been uploaded for your course'
    );
  END IF;

  IF v_ppt_new THEN
    v_ppt_label := COALESCE(
      NULLIF(btrim(NEW.ppt_title), ''),
      NULLIF(btrim(NEW.title), ''),
      COALESCE(v_topic_title, 'Topic') || ' — Part ' || NEW.part_number
    );
    INSERT INTO public.batch_update_broadcasts (
      subject_id, semester_number, unit_number, topic_id, update_type, title
    ) VALUES (
      v_subject_id, COALESCE(v_sem, 1), v_unit_number, NEW.topic_id, 'ppt',
      v_ppt_label || ' slides (PPT) have been uploaded for your course'
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_broadcast_topic_video_part_upload ON public.topic_video_parts;
CREATE TRIGGER trg_broadcast_topic_video_part_upload
  AFTER INSERT OR UPDATE OF video_status, video_storage_path, ppt_status, ppt_storage_path, visibility
  ON public.topic_video_parts
  FOR EACH ROW
  EXECUTE FUNCTION public.broadcast_topic_video_part_upload();

REVOKE ALL ON FUNCTION public.broadcast_topic_video_part_upload() FROM PUBLIC, anon, authenticated;

COMMIT;
