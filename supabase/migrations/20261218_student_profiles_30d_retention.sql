-- =============================================================================
-- Qoncepto Migration: 30-Day Retention & Auto-Purge for Deleted Student Profiles
-- =============================================================================
-- Fixes why deleted users vanished immediately from `public.student_profiles`:
--   1. Drops ANY foreign key on `public.student_profiles` (and `video_watch_logs`)
--      referencing `auth.users` OR `public.profiles` so deleting a user's auth
--      account or `public.profiles` row NEVER cascade-deletes `student_profiles`.
--   2. Ensures `account_status`, `deleted_at`, and `purge_after` columns exist
--      on `public.student_profiles` (30-day retention window).
--   3. Adds `public.purge_expired_deleted_student_profiles()` which permanently
--      erases deleted rows once 30 days have passed since `deleted_at`.
--   4. Schedules a daily `pg_cron` job automatically when `pg_cron` is enabled
--      in Supabase (and fails safely if `pg_cron` is not enabled yet).
-- =============================================================================

BEGIN;

-- 1. Drop ALL FKs from `public.student_profiles` -> `auth.users` OR `public.profiles`
DO $$
DECLARE
  v_constraint text;
BEGIN
  FOR v_constraint IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class rel     ON rel.oid = c.conrelid
    JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
    JOIN pg_class ref     ON ref.oid = c.confrelid
    JOIN pg_namespace ref_nsp ON ref_nsp.oid = ref.relnamespace
    WHERE c.contype = 'f'
      AND nsp.nspname = 'public'
      AND rel.relname = 'student_profiles'
      AND (
        (ref_nsp.nspname = 'auth'   AND ref.relname = 'users')
        OR (ref_nsp.nspname = 'public' AND ref.relname = 'profiles')
      )
  LOOP
    EXECUTE format(
      'ALTER TABLE public.student_profiles DROP CONSTRAINT IF EXISTS %I',
      v_constraint
    );
  END LOOP;
END $$;

-- 2. Drop ALL FKs from `public.video_watch_logs` -> `auth.users` OR `public.profiles`
DO $$
DECLARE
  v_constraint text;
BEGIN
  FOR v_constraint IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class rel     ON rel.oid = c.conrelid
    JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
    JOIN pg_class ref     ON ref.oid = c.confrelid
    JOIN pg_namespace ref_nsp ON ref_nsp.oid = ref.relnamespace
    WHERE c.contype = 'f'
      AND nsp.nspname = 'public'
      AND rel.relname = 'video_watch_logs'
      AND (
        (ref_nsp.nspname = 'auth'   AND ref.relname = 'users')
        OR (ref_nsp.nspname = 'public' AND ref.relname = 'profiles')
      )
  LOOP
    EXECUTE format(
      'ALTER TABLE public.video_watch_logs DROP CONSTRAINT IF EXISTS %I',
      v_constraint
    );
  END LOOP;
END $$;

-- 3. Ensure lifecycle & 30-day retention columns exist on `public.student_profiles`
ALTER TABLE public.student_profiles
  ADD COLUMN IF NOT EXISTS account_status text        NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS deleted_at     timestamptz,
  ADD COLUMN IF NOT EXISTS purge_after    timestamptz;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'student_profiles_account_status_check'
  ) THEN
    ALTER TABLE public.student_profiles
      ADD CONSTRAINT student_profiles_account_status_check
      CHECK (account_status IN ('active', 'deleted'));
  END IF;
END $$;

-- Backfill `purge_after` for any previously soft-deleted rows missing it
UPDATE public.student_profiles
SET purge_after = deleted_at + interval '30 days'
WHERE account_status = 'deleted'
  AND deleted_at IS NOT NULL
  AND purge_after IS NULL;

CREATE INDEX IF NOT EXISTS idx_student_profiles_account_status
  ON public.student_profiles (account_status);

CREATE INDEX IF NOT EXISTS idx_student_profiles_deleted_purge_after
  ON public.student_profiles (purge_after)
  WHERE account_status = 'deleted';

-- 4. Permanent 30-day auto-purge function (service_role / postgres / pg_cron only)
CREATE OR REPLACE FUNCTION public.purge_expired_deleted_student_profiles()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deleted integer := 0;
BEGIN
  DELETE FROM public.student_profiles
  WHERE account_status = 'deleted'
    AND (
      (purge_after IS NOT NULL AND purge_after <= now())
      OR (deleted_at IS NOT NULL AND deleted_at <= now() - interval '30 days')
    );

  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END;
$$;

REVOKE ALL ON FUNCTION public.purge_expired_deleted_student_profiles() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.purge_expired_deleted_student_profiles() FROM anon;
REVOKE ALL ON FUNCTION public.purge_expired_deleted_student_profiles() FROM authenticated;

-- 5. Auto-schedule daily purge via `pg_cron` if the extension is enabled
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule(jobid)
    FROM cron.job
    WHERE jobname = 'qoncepto_purge_deleted_student_profiles';

    PERFORM cron.schedule(
      'qoncepto_purge_deleted_student_profiles',
      '0 2 * * *',
      'SELECT public.purge_expired_deleted_student_profiles();'
    );
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    -- Ignore if pg_cron schema is not enabled; app-triggered sweeps still run
    NULL;
END $$;

COMMIT;
