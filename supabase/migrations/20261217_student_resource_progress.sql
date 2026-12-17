-- =============================================================================
-- Qoncepto Migration: Dynamic Study Resource Progress Tracking
-- =============================================================================
-- Tracks manual "Mark as Completed" completions per student across up to 4
-- resource sections:
--   - 'notes'       (free & paid users — Chapter Notes PDFs)
--   - 'video'       (Semester Batch / Year Combo buyers — Topic Video Lectures)
--   - 'ppt'         (Semester Batch / Year Combo buyers — Teacher PPTs)
--   - 'short_notes' (Semester Batch / Year Combo buyers — Short Notes)
--
-- Subject % and Overall Semester % are always computed dynamically against the
-- live count of currently uploaded & active resources, so uploading new content
-- in Qoncepto Studio automatically recalibrates every student's progress bars.
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.student_resource_progress (
  user_id       uuid        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  subject_id    uuid        NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  resource_type text        NOT NULL CHECK (resource_type IN ('video', 'notes', 'ppt', 'short_notes')),
  resource_id   uuid        NOT NULL,
  completed_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, resource_type, resource_id)
);

CREATE INDEX IF NOT EXISTS idx_student_resource_progress_user_subject
  ON public.student_resource_progress (user_id, subject_id);

ALTER TABLE public.student_resource_progress ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.student_resource_progress FROM PUBLIC;
REVOKE ALL ON TABLE public.student_resource_progress FROM anon;
REVOKE ALL ON TABLE public.student_resource_progress FROM authenticated;
GRANT SELECT ON TABLE public.student_resource_progress TO authenticated;

DROP POLICY IF EXISTS student_resource_progress_select_own ON public.student_resource_progress;
CREATE POLICY student_resource_progress_select_own
  ON public.student_resource_progress
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

-- Verifies active Semester Batch or Year Combo entitlement covering a subject
CREATE OR REPLACE FUNCTION public.has_active_semester_batch(
  p_user_id    uuid,
  p_subject_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_entitlements e
    JOIN public.curriculum_subjects cs
      ON cs.subject_id = p_subject_id
     AND cs.is_active = true
    WHERE e.user_id = p_user_id
      AND e.status = 'active'
      AND e.starts_at <= now()
      AND (e.expires_at IS NULL OR e.expires_at > now())
      AND (
        e.semester_number = cs.semester_number
        OR cs.semester_number = ANY(e.semester_numbers)
      )
  );
$$;

REVOKE ALL ON FUNCTION public.has_active_semester_batch(uuid, uuid) FROM PUBLIC;

-- Atomic server-verified toggle for "Mark as Completed"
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

  -- Notes are free for all students; videos, PPTs, and short notes require an active Semester/Year batch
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

    IF p_resource_type = 'video' THEN
      SELECT EXISTS (
        SELECT 1
        FROM public.subject_note_topics t
        WHERE t.id = p_resource_id
          AND t.subject_id = p_subject_id
          AND t.is_active = true
          AND (t.visibility IS NULL OR t.visibility = 'published')
          AND (t.video_status IS NULL OR t.video_status = 'ready')
          AND t.video_storage_path IS NOT NULL
          AND btrim(t.video_storage_path) <> ''
      ) INTO v_resource_ok;

      IF NOT v_resource_ok THEN
        RAISE EXCEPTION 'Video lecture is not published yet';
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

REVOKE ALL ON FUNCTION public.toggle_resource_completion(uuid, text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.toggle_resource_completion(uuid, text, uuid) TO authenticated;

COMMIT;