-- =============================================================================
-- Qoncepto Migration: Harden Watch-Hour Heartbeat Against Telemetry Fraud
-- =============================================================================
-- Fixes in `log_watch_heartbeat` (20261119):
--   1. Daily cap used a CLIENT-supplied video duration  -> now read from
--      `topic_video_durations`, written server-side from the R2 HLS playlist.
--   2. No minimum gap between heartbeats (script spam)    -> per-student throttle
--      (>= 25 s between credited beats, across ALL videos) under an advisory lock.
--   3. Credit was a client-supplied increment             -> credit = min(30 s,
--      real elapsed time since the student's previous credited beat).
--   4. CLIENT-supplied subject_id (could redirect payouts) -> derived from the topic.
--   5. Any UUID accepted as a video                       -> must be an active topic
--      that actually has a video.
-- The new RPC signature is `log_watch_heartbeat(p_video_id uuid)`.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. Authoritative lecture durations (server-written only)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.topic_video_durations (
  topic_id         uuid PRIMARY KEY
                   REFERENCES public.subject_note_topics(id) ON DELETE CASCADE,
  duration_seconds integer NOT NULL
                   CHECK (duration_seconds > 0 AND duration_seconds <= 43200),
  source           text NOT NULL DEFAULT 'r2_hls_manifest',
  updated_at       timestamptz NOT NULL DEFAULT now()
);

-- RLS on with NO policies: students can neither read nor write. Only the
-- service role (Next.js server) and SECURITY DEFINER functions touch this table.
ALTER TABLE public.topic_video_durations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.topic_video_durations FROM anon, authenticated;

-- Supports the per-student "last heartbeat" lookup
CREATE INDEX IF NOT EXISTS idx_video_watch_logs_user_date_updated
  ON public.video_watch_logs (user_id, log_date, updated_at DESC);

-- -----------------------------------------------------------------------------
-- 2. Replace the client-trusting RPC
-- -----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.log_watch_heartbeat(uuid, uuid, uuid, integer, integer);

CREATE OR REPLACE FUNCTION public.log_watch_heartbeat(p_video_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  c_heartbeat_seconds   CONSTANT integer := 30;
  c_min_gap_seconds     CONSTANT integer := 25;
  c_unknown_cap_seconds CONSTANT integer := 14400; -- 4 h if duration not yet known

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

  -- Subject and duration come from the database, never from the client.
  SELECT COALESCE(t.subject_id, u.subject_id), d.duration_seconds
    INTO v_subject_id, v_duration
  FROM public.subject_note_topics t
  LEFT JOIN public.subject_note_units    u ON u.id = t.note_unit_id
  LEFT JOIN public.topic_video_durations d ON d.topic_id = t.id
  WHERE t.id = p_video_id
    AND t.is_active = true
    AND t.video_storage_path IS NOT NULL;

  IF NOT FOUND OR v_subject_id IS NULL THEN
    RAISE EXCEPTION 'Unknown or inactive video' USING ERRCODE = 'P0002';
  END IF;

  -- Serialize all heartbeats of this student (across tabs / videos) so the
  -- throttle check below cannot be raced by parallel requests.
  PERFORM pg_advisory_xact_lock(
    hashtextextended('watch_heartbeat:' || v_uid::text, 0)
  );

  SELECT max(l.updated_at)
    INTO v_last_beat
  FROM public.video_watch_logs l
  WHERE l.user_id = v_uid
    AND l.log_date >= CURRENT_DATE - 1;

  -- Too soon since the last credited beat (spam, or a second tab/video):
  -- credit nothing, just report today's total for this video.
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

  -- Credit never exceeds real time elapsed since the previous credited beat.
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
      WHEN l.seconds_watched >= v_cap THEN l.seconds_watched -- never shrink history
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

COMMIT;
