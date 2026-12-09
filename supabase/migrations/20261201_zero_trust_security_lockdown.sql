-- =============================================================================
-- Qoncepto Zero-Trust Database Security & RLS Lockdown Migration
-- =============================================================================
-- Closes all PostgREST / anon / client-mutation bypass vectors:
--   1. Enables Row Level Security (RLS) on all 13 public academic/student tables
--      and REVOKES ALL privileges from `anon`.
--   2. Default-denies `authenticated` on `public.subject_note_topics` (which
--      contains `compiled_notes`, `pdf_storage_path`, and `video_storage_path`):
--      ALL topic reads flow through Qoncepto's verified Next.js server DAL
--      (`src/lib/dal/content-access.ts`) using `SUPABASE_SERVICE_ROLE_KEY`.
--   3. Revokes direct `INSERT`, `UPDATE`, and `DELETE` on `public.profiles` and
--      `public.student_profiles` from `anon` and `authenticated` — students can
--      SELECT only their own row (`auth.uid()::text = user_id::text`), while all
--      writes flow through server-validated Next.js Server Actions / DB triggers.
--   4. Restricts read-only academic catalog tables to `authenticated` rows with
--      `is_active = true` only.
--   5. Fixes `enrich_student_profile_row()` so `NEW.email` is ALWAYS overwritten
--      from authoritative `auth.users.email` (closes email-spoofing vector).
--   6. Gates `sync_auth_user_to_student_profile()` so `student_profiles` rows are
--      only created/synced for confirmed accounts (`email_confirmed_at` or
--      `phone_confirmed_at` IS NOT NULL, and not anonymous).
--   7. Hardens `log_watch_heartbeat(p_video_id)` to verify active student
--      curriculum enrollment and confirmed identity before crediting watch time.
--
-- IMPORTANT DEPLOYMENT ORDER:
--   Provision `SUPABASE_SERVICE_ROLE_KEY` and `DRM_SIGNING_SECRET` on the live
--   Next.js Cloudflare Worker and deploy the hardened codebase BEFORE applying
--   this migration so `subject_note_topics` reads and `profiles`/`student_profiles`
--   writes continue seamlessly through the server-only admin client.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. Enable RLS & Revoke ALL `anon` access on all 13 public application tables
-- -----------------------------------------------------------------------------
DO $$
DECLARE
  tbl text;
  all_tables text[] := ARRAY[
    'profiles',
    'student_profiles',
    'universities',
    'colleges',
    'courses',
    'departments',
    'college_courses',
    'college_course_departments',
    'semesters',
    'subjects',
    'curriculum_subjects',
    'subject_note_units',
    'subject_note_topics'
  ];
BEGIN
  FOREACH tbl IN ARRAY all_tables LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC', tbl);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM anon', tbl);
  END LOOP;
END
$$;

-- -----------------------------------------------------------------------------
-- 2. Default-Deny `public.subject_note_topics` for `authenticated`
--    (Server DAL with service_role is the sole reader; closes PostgREST exfiltration
--    of `compiled_notes`, `pdf_storage_path`, and `video_storage_path`.)
-- -----------------------------------------------------------------------------
REVOKE ALL ON TABLE public.subject_note_topics FROM authenticated;

DO $$
DECLARE
  pol record;
BEGIN
  FOR pol IN
    SELECT policyname
    FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'subject_note_topics'
  LOOP
    EXECUTE format(
      'DROP POLICY IF EXISTS %I ON public.subject_note_topics',
      pol.policyname
    );
  END LOOP;
END
$$;

-- -----------------------------------------------------------------------------
-- 3. Lock Down `public.profiles` & `public.student_profiles`
--    - `authenticated` may ONLY SELECT their own row (`auth.uid()::text = user_id::text`)
--    - Direct PostgREST INSERT / UPDATE / DELETE are REVOKED (all mutations happen
--      via verified Next.js Server Actions using `SUPABASE_SERVICE_ROLE_KEY` or
--      SECURITY DEFINER triggers).
-- -----------------------------------------------------------------------------
REVOKE ALL ON TABLE public.profiles FROM authenticated;
GRANT SELECT ON TABLE public.profiles TO authenticated;

REVOKE ALL ON TABLE public.student_profiles FROM authenticated;
GRANT SELECT ON TABLE public.student_profiles TO authenticated;

DO $$
DECLARE
  pol record;
BEGIN
  FOR pol IN
    SELECT tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN ('profiles', 'student_profiles')
  LOOP
    EXECUTE format(
      'DROP POLICY IF EXISTS %I ON public.%I',
      pol.policyname,
      pol.tablename
    );
  END LOOP;
END
$$;

CREATE POLICY profiles_select_own_authenticated
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (auth.uid()::text = user_id::text);

CREATE POLICY student_profiles_select_own_authenticated
  ON public.student_profiles
  FOR SELECT
  TO authenticated
  USING (auth.uid()::text = user_id::text);

-- -----------------------------------------------------------------------------
-- 4. Read-Only Active Catalog Policies for `authenticated`
-- -----------------------------------------------------------------------------
DO $$
DECLARE
  tbl text;
  pol record;
  catalog_tables text[] := ARRAY[
    'universities',
    'colleges',
    'courses',
    'departments',
    'college_courses',
    'college_course_departments',
    'semesters',
    'subjects',
    'curriculum_subjects',
    'subject_note_units'
  ];
BEGIN
  FOREACH tbl IN ARRAY catalog_tables LOOP
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM authenticated', tbl);
    EXECUTE format('GRANT SELECT ON TABLE public.%I TO authenticated', tbl);

    FOR pol IN
      SELECT policyname
      FROM pg_policies
      WHERE schemaname = 'public' AND tablename = tbl
    LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', pol.policyname, tbl);
    END LOOP;

    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (is_active = true)',
      tbl || '_select_active_authenticated',
      tbl
    );
  END LOOP;
END
$$;

-- -----------------------------------------------------------------------------
-- 5. Fix `enrich_student_profile_row()`: NEVER allow `NEW.email` spoofing;
--    always bind `NEW.email` to authoritative `auth.users.email`.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.enrich_student_profile_row()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_email           text;
  v_meta_full_name  text;
  v_meta_phone      text;
  v_sem_num         smallint;
  v_course_name     text;
  v_college_name    text;
  v_university_name text;
  v_dept_name       text;
BEGIN
  SELECT
    u.email,
    COALESCE(
      NULLIF(TRIM(u.raw_user_meta_data->>'full_name'), ''),
      NULLIF(TRIM(u.raw_user_meta_data->>'name'), '')
    ),
    COALESCE(
      NULLIF(TRIM(u.raw_user_meta_data->>'phone_number'), ''),
      NULLIF(TRIM(u.raw_user_meta_data->>'phone'), ''),
      NULLIF(TRIM(u.phone), '')
    )
  INTO v_email, v_meta_full_name, v_meta_phone
  FROM auth.users u
  WHERE u.id::text = NEW.user_id::text;

  -- Always enforce authoritative email from auth.users (prevents spoofing)
  NEW.email     := v_email;
  NEW.full_name := COALESCE(NULLIF(TRIM(NEW.full_name), ''), v_meta_full_name);
  NEW.phone     := COALESCE(NULLIF(TRIM(NEW.phone), ''), v_meta_phone);

  IF NEW.semester_id IS NOT NULL THEN
    SELECT
      s.semester_number,
      COALESCE(c.short_name, c.name),
      col.name,
      COALESCE(uni.short_name, uni.name)
    INTO v_sem_num, v_course_name, v_college_name, v_university_name
    FROM public.semesters s
    JOIN public.college_courses cc ON cc.id = s.college_course_id
    JOIN public.courses c          ON c.id  = cc.course_id
    JOIN public.colleges col       ON col.id = cc.college_id
    JOIN public.universities uni   ON uni.id = col.university_id
    WHERE s.id = NEW.semester_id;

    NEW.semester_number := v_sem_num;
    NEW.course_name     := v_course_name;
    NEW.college_name    := v_college_name;
    NEW.university_name := v_university_name;
  ELSE
    NEW.semester_number := NULL;
    NEW.course_name     := NULL;
    NEW.college_name    := NULL;
    NEW.university_name := NULL;
  END IF;

  IF NEW.college_course_department_id IS NOT NULL THEN
    SELECT COALESCE(d.short_name, d.name)
    INTO v_dept_name
    FROM public.college_course_departments ccd
    JOIN public.departments d ON d.id = ccd.department_id
    WHERE ccd.id = NEW.college_course_department_id;

    NEW.department_name := v_dept_name;
  ELSE
    NEW.department_name := NULL;
  END IF;

  NEW.updated_at := COALESCE(NEW.updated_at, now());
  RETURN NEW;
END;
$$;

-- -----------------------------------------------------------------------------
-- 6. Gate `sync_auth_user_to_student_profile()` on verified non-anonymous users
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.sync_auth_user_to_student_profile()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_full_name text;
  v_phone     text;
BEGIN
  -- Do not provision student profiles for anonymous or unconfirmed sign-ups
  IF COALESCE(NEW.is_anonymous, false) = true THEN
    RETURN NEW;
  END IF;

  IF NEW.email_confirmed_at IS NULL AND NEW.phone_confirmed_at IS NULL THEN
    RETURN NEW;
  END IF;

  v_full_name := COALESCE(
    NULLIF(TRIM(NEW.raw_user_meta_data->>'full_name'), ''),
    NULLIF(TRIM(NEW.raw_user_meta_data->>'name'), '')
  );
  v_phone := COALESCE(
    NULLIF(TRIM(NEW.raw_user_meta_data->>'phone_number'), ''),
    NULLIF(TRIM(NEW.raw_user_meta_data->>'phone'), ''),
    NULLIF(TRIM(NEW.phone), '')
  );

  INSERT INTO public.profiles (user_id, onboarding_completed)
  VALUES (NEW.id::text, false)
  ON CONFLICT (user_id) DO NOTHING;

  INSERT INTO public.student_profiles (user_id, full_name, email, phone, updated_at)
  VALUES (NEW.id::text, v_full_name, NEW.email, v_phone, now())
  ON CONFLICT (user_id) DO UPDATE
  SET
    full_name  = COALESCE(EXCLUDED.full_name, public.student_profiles.full_name),
    email      = EXCLUDED.email,
    phone      = COALESCE(EXCLUDED.phone, public.student_profiles.phone),
    updated_at = now();

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_auth_user_to_student_profile ON auth.users;
CREATE TRIGGER trg_sync_auth_user_to_student_profile
  AFTER INSERT OR UPDATE OF email, phone, email_confirmed_at, phone_confirmed_at, raw_user_meta_data ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_auth_user_to_student_profile();

-- -----------------------------------------------------------------------------
-- 7. Harden `log_watch_heartbeat(p_video_id)` with Verified Identity +
--    Active Curriculum Enrollment Check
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

  -- Require verified non-anonymous student account
  IF NOT EXISTS (
    SELECT 1
    FROM auth.users u
    WHERE u.id = v_uid
      AND COALESCE(u.is_anonymous, false) = false
      AND (u.email_confirmed_at IS NOT NULL OR u.phone_confirmed_at IS NOT NULL)
  ) THEN
    RAISE EXCEPTION 'Verified student account required' USING ERRCODE = '42501';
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

  -- Verify the student is actually enrolled in a curriculum that includes this subject
  SELECT EXISTS (
    SELECT 1
    FROM public.student_profiles sp
    JOIN public.semesters s                   ON s.id = sp.semester_id AND s.is_active = true
    JOIN public.college_courses cc            ON cc.id = s.college_course_id AND cc.is_active = true
    JOIN public.colleges col                  ON col.id = cc.college_id AND col.is_active = true
    JOIN public.college_course_departments ccd ON ccd.id = sp.college_course_department_id AND ccd.is_active = true
    JOIN public.curriculum_subjects cs        ON cs.university_id = col.university_id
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

  -- Serialize all heartbeats of this student (across tabs / videos)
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

COMMIT;
