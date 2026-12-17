-- =============================================================================
-- Qoncepto Migration: Preserve Watch-Hour Logs & Student Directory on Account Deletion
-- =============================================================================
-- Why:
--   1. Faculty payouts depend on `public.video_watch_logs` and
--      `public.teacher_watch_hours_report`. Previously `video_watch_logs.user_id`
--      had `ON DELETE CASCADE` to `auth.users(id)`, which erased teacher watch
--      hours whenever a student deleted their account.
--   2. `public.student_profiles` serves as Qoncepto's historical directory and
--      audit ledger. Deleting an account should remove the student from
--      `auth.users` (revoking login & sessions) while preserving their
--      `student_profiles` row marked `account_status = 'deleted'` and keeping
--      all `video_watch_logs` rows intact.
-- =============================================================================

BEGIN;

-- 1. Drop any FK from `public.video_watch_logs` -> `auth.users` so deleting an
--    auth user NEVER cascade-deletes teacher watch-hour records.
DO $$
DECLARE
  v_constraint text;
BEGIN
  FOR v_constraint IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class rel ON rel.oid = c.conrelid
    JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
    JOIN pg_class ref ON ref.oid = c.confrelid
    JOIN pg_namespace ref_nsp ON ref_nsp.oid = ref.relnamespace
    WHERE c.contype = 'f'
      AND nsp.nspname = 'public'
      AND rel.relname = 'video_watch_logs'
      AND ref_nsp.nspname = 'auth'
      AND ref.relname = 'users'
  LOOP
    EXECUTE format(
      'ALTER TABLE public.video_watch_logs DROP CONSTRAINT IF EXISTS %I',
      v_constraint
    );
  END LOOP;
END $$;

-- 2. Drop any FK from `public.student_profiles` -> `auth.users` so deleting an
--    auth user NEVER cascade-deletes or blocks deletion on `student_profiles`.
DO $$
DECLARE
  v_constraint text;
BEGIN
  FOR v_constraint IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class rel ON rel.oid = c.conrelid
    JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
    JOIN pg_class ref ON ref.oid = c.confrelid
    JOIN pg_namespace ref_nsp ON ref_nsp.oid = ref.relnamespace
    WHERE c.contype = 'f'
      AND nsp.nspname = 'public'
      AND rel.relname = 'student_profiles'
      AND ref_nsp.nspname = 'auth'
      AND ref.relname = 'users'
  LOOP
    EXECUTE format(
      'ALTER TABLE public.student_profiles DROP CONSTRAINT IF EXISTS %I',
      v_constraint
    );
  END LOOP;
END $$;

-- 3. Track account lifecycle status on `public.student_profiles`
ALTER TABLE public.student_profiles
  ADD COLUMN IF NOT EXISTS account_status text NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS deleted_at     timestamptz;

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

CREATE INDEX IF NOT EXISTS idx_student_profiles_account_status
  ON public.student_profiles (account_status);

COMMIT;
