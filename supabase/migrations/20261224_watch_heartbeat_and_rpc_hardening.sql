-- ============================================================================
-- Watch Heartbeat Entitlement Enforcement & Trigger Function Grant Hardening
-- ============================================================================
-- 1. Updates `public.log_watch_heartbeat(p_video_id)` to verify an active
--    purchased course entitlement via `public.has_active_semester_batch()`
--    instead of profile semester membership (blocks unpaid heartbeat spoofing
--    and fixes watch-hour logging for multi-semester batch buyers).
-- 2. Revokes unnecessary direct `EXECUTE` grants from `PUBLIC`, `anon`, and
--    `authenticated` on internal `SECURITY DEFINER` trigger functions.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.log_watch_heartbeat(p_video_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'auth', 'pg_temp'
AS $function$
DECLARE
  c_heartbeat_seconds   CONSTANT integer := 30;
  c_min_gap_seconds     CONSTANT integer := 25;
  c_unknown_cap_seconds CONSTANT integer := 14400;

  v_uid        uuid;
  v_subject_id uuid;
  v_duration   integer;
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

  -- Enforce active paid course entitlement covering this subject (department-pinned)
  IF NOT public.has_active_semester_batch(v_uid, v_subject_id) THEN
    RAISE EXCEPTION 'Active course purchase required' USING ERRCODE = '42501';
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
$function$;

REVOKE EXECUTE ON FUNCTION public.enrich_student_profile_row() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.sync_auth_user_to_student_profile() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated;
