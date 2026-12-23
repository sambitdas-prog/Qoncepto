-- =============================================================================
-- Qoncepto Migration: Cashfree Payment Orders & Entitlement Security Hardening
-- =============================================================================
-- Resolves:
--   1. Adds `university_id`, `course_id`, `department_id`, `payment_order_id`
--      to `public.user_entitlements` to prevent department-hopping exploits.
--   2. Adds partial unique index on active `(user_id, plan_code, department_id)`
--      to prevent TOCTOU race-condition duplicate entitlements.
--   3. Creates server-authoritative `public.payment_orders` ledger with strict
--      RLS and an atomic, idempotent `fulfill_payment_order()` RPC (service-role only).
--   4. Revokes `anon`/`authenticated` EXECUTE on `has_active_semester_batch()`
--      and hardens its scope checks + `toggle_resource_completion()` table refs.
--   5. Enforces HTTPS-only `thumbnail_url` constraint + `course_id` FK index on
--      `public.course_catalog`.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. Payment Orders Ledger (`public.payment_orders`)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.payment_orders (
  id                  uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_order_id   text        NOT NULL UNIQUE,
  provider            text        NOT NULL DEFAULT 'cashfree'
                                  CHECK (provider IN ('cashfree')),
  provider_env        text        NOT NULL DEFAULT 'sandbox'
                                  CHECK (provider_env IN ('sandbox', 'production')),
  provider_order_id   text,
  provider_payment_id text        UNIQUE,
  payment_session_id  text,
  user_id             uuid        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  course_catalog_id   uuid        NOT NULL REFERENCES public.course_catalog(id) ON DELETE RESTRICT,
  university_id       uuid        NOT NULL REFERENCES public.universities(id) ON DELETE RESTRICT,
  course_id           uuid        NOT NULL REFERENCES public.courses(id) ON DELETE RESTRICT,
  department_id       uuid        REFERENCES public.departments(id) ON DELETE RESTRICT,
  plan_code           text        NOT NULL,
  plan_type           text        NOT NULL CHECK (plan_type IN ('semester', 'year')),
  semester_number     smallint    CHECK (semester_number IS NULL OR (semester_number BETWEEN 1 AND 8)),
  semester_numbers    smallint[]  NOT NULL CHECK (cardinality(semester_numbers) >= 1),
  validity_months     smallint    NOT NULL CHECK (validity_months BETWEEN 1 AND 48),
  amount_paise        integer     NOT NULL CHECK (amount_paise > 0),
  currency            text        NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  status              text        NOT NULL DEFAULT 'created'
                                  CHECK (status IN ('created', 'paid', 'failed', 'expired', 'cancelled')),
  paid_at             timestamptz,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_payment_orders_user_created
  ON public.payment_orders (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_payment_orders_catalog
  ON public.payment_orders (course_catalog_id);

CREATE INDEX IF NOT EXISTS idx_payment_orders_scope
  ON public.payment_orders (university_id, course_id, department_id);

ALTER TABLE public.payment_orders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.payment_orders FROM PUBLIC;
REVOKE ALL ON TABLE public.payment_orders FROM anon;
REVOKE ALL ON TABLE public.payment_orders FROM authenticated;
GRANT SELECT ON TABLE public.payment_orders TO authenticated;

DROP POLICY IF EXISTS payment_orders_select_own ON public.payment_orders;
CREATE POLICY payment_orders_select_own
  ON public.payment_orders
  FOR SELECT
  TO authenticated
  USING ((select auth.uid()) = user_id);

-- -----------------------------------------------------------------------------
-- 2. Harden `public.user_entitlements` (Academic Scope Pinning + Uniqueness)
-- -----------------------------------------------------------------------------
ALTER TABLE public.user_entitlements
  ADD COLUMN IF NOT EXISTS university_id    uuid REFERENCES public.universities(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS course_id        uuid REFERENCES public.courses(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS department_id    uuid REFERENCES public.departments(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS payment_order_id uuid REFERENCES public.payment_orders(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_user_entitlements_scope
  ON public.user_entitlements (user_id, university_id, course_id, department_id)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS idx_user_entitlements_payment_order
  ON public.user_entitlements (payment_order_id)
  WHERE payment_order_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_user_entitlements_active_plan
  ON public.user_entitlements (
    user_id,
    plan_code,
    COALESCE(department_id, '00000000-0000-0000-0000-000000000000'::uuid)
  )
  WHERE status = 'active';

-- -----------------------------------------------------------------------------
-- 3. Harden `public.course_catalog` (HTTPS Thumbnails + FK Index)
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_course_catalog_course_id
  ON public.course_catalog (course_id);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'course_catalog_thumbnail_https'
      AND conrelid = 'public.course_catalog'::regclass
  ) THEN
    ALTER TABLE public.course_catalog
      ADD CONSTRAINT course_catalog_thumbnail_https
      CHECK (thumbnail_url IS NULL OR thumbnail_url ~ '^https://[^[:space:]]+$');
  END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 4. Atomic Idempotent Payment Fulfillment RPC (service_role ONLY)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fulfill_payment_order(
  p_merchant_order_id   text,
  p_provider_payment_id text,
  p_verified_amount_paise integer,
  p_verified_currency   text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order       public.payment_orders%ROWTYPE;
  v_starts_at   timestamptz := now();
  v_expires_at  timestamptz;
BEGIN
  IF p_merchant_order_id IS NULL OR btrim(p_merchant_order_id) = '' THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_order_id');
  END IF;

  SELECT *
  INTO v_order
  FROM public.payment_orders
  WHERE merchant_order_id = p_merchant_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'order_not_found');
  END IF;

  -- Strictly verify currency and amount against the server-recorded order ledger
  IF upper(COALESCE(p_verified_currency, '')) <> v_order.currency THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'currency_mismatch');
  END IF;

  IF p_verified_amount_paise IS DISTINCT FROM v_order.amount_paise THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'amount_mismatch');
  END IF;

  -- Idempotent short-circuit if already fulfilled
  IF v_order.status = 'paid' THEN
    RETURN jsonb_build_object(
      'ok', true,
      'already_fulfilled', true,
      'user_id', v_order.user_id,
      'plan_code', v_order.plan_code,
      'semester_numbers', v_order.semester_numbers
    );
  END IF;

  -- Guard against provider_payment_id replay across different orders
  IF p_provider_payment_id IS NOT NULL AND EXISTS (
    SELECT 1
    FROM public.payment_orders po
    WHERE po.provider_payment_id = p_provider_payment_id
      AND po.id <> v_order.id
  ) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'payment_id_replayed');
  END IF;

  UPDATE public.payment_orders
  SET
    status = 'paid',
    provider_payment_id = COALESCE(NULLIF(btrim(p_provider_payment_id), ''), provider_payment_id),
    paid_at = v_starts_at,
    updated_at = v_starts_at
  WHERE id = v_order.id;

  v_expires_at := v_starts_at + make_interval(months => v_order.validity_months);

  INSERT INTO public.user_entitlements (
    user_id,
    plan_code,
    semester_number,
    semester_numbers,
    subject_id,
    university_id,
    course_id,
    department_id,
    payment_order_id,
    status,
    starts_at,
    expires_at,
    created_at,
    updated_at
  )
  VALUES (
    v_order.user_id,
    v_order.plan_code,
    v_order.semester_number,
    v_order.semester_numbers,
    NULL,
    v_order.university_id,
    v_order.course_id,
    v_order.department_id,
    v_order.id,
    'active',
    v_starts_at,
    v_expires_at,
    v_starts_at,
    v_starts_at
  )
  ON CONFLICT (
    user_id,
    plan_code,
    COALESCE(department_id, '00000000-0000-0000-0000-000000000000'::uuid)
  ) WHERE status = 'active'
  DO UPDATE SET
    expires_at = GREATEST(COALESCE(public.user_entitlements.expires_at, EXCLUDED.expires_at), EXCLUDED.expires_at),
    payment_order_id = EXCLUDED.payment_order_id,
    university_id = COALESCE(public.user_entitlements.university_id, EXCLUDED.university_id),
    course_id = COALESCE(public.user_entitlements.course_id, EXCLUDED.course_id),
    updated_at = v_starts_at;

  RETURN jsonb_build_object(
    'ok', true,
    'already_fulfilled', false,
    'user_id', v_order.user_id,
    'plan_code', v_order.plan_code,
    'semester_numbers', v_order.semester_numbers
  );
END;
$$;

REVOKE ALL ON FUNCTION public.fulfill_payment_order(text, text, integer, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.fulfill_payment_order(text, text, integer, text) FROM anon;
REVOKE ALL ON FUNCTION public.fulfill_payment_order(text, text, integer, text) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.fulfill_payment_order(text, text, integer, text) TO service_role;

-- -----------------------------------------------------------------------------
-- 5. Harden `has_active_semester_batch()` & `toggle_resource_completion()`
-- -----------------------------------------------------------------------------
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
      AND (e.university_id IS NULL OR e.university_id = cs.university_id)
      AND (e.course_id IS NULL OR e.course_id = cs.course_id)
      AND (
        e.department_id IS NULL
        OR cs.department_id IS NULL
        OR e.department_id = cs.department_id
      )
      AND (
        e.subject_id = p_subject_id
        OR e.semester_number = cs.semester_number
        OR cs.semester_number = ANY(e.semester_numbers)
      )
  );
$$;

REVOKE ALL ON FUNCTION public.has_active_semester_batch(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.has_active_semester_batch(uuid, uuid) FROM anon;
REVOKE ALL ON FUNCTION public.has_active_semester_batch(uuid, uuid) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.has_active_semester_batch(uuid, uuid) TO service_role;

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

  -- Notes are free library; video, ppt, short_notes require an active scoped entitlement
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
      RAISE EXCEPTION 'Active course purchase required';
    END IF;

    IF p_resource_type = 'video' THEN
      SELECT (
        EXISTS (
          SELECT 1
          FROM public.topic_video_parts p
          WHERE p.id = p_resource_id
            AND p.subject_id = p_subject_id
            AND p.is_active = true
            AND COALESCE(p.visibility, 'published') = 'published'
            AND COALESCE(p.video_status, 'ready') = 'ready'
            AND p.video_storage_path IS NOT NULL
        )
        OR EXISTS (
          SELECT 1
          FROM public.subject_video_paths t
          WHERE t.id = p_resource_id
            AND t.subject_id = p_subject_id
            AND t.is_active = true
            AND COALESCE(t.visibility, 'published') = 'published'
            AND COALESCE(t.video_status, 'ready') = 'ready'
            AND t.video_storage_path IS NOT NULL
        )
      ) INTO v_resource_ok;

      IF NOT v_resource_ok THEN
        RAISE EXCEPTION 'Video lecture is not available yet';
      END IF;
    ELSIF p_resource_type = 'ppt' THEN
      SELECT (
        EXISTS (
          SELECT 1
          FROM public.topic_video_parts p
          WHERE p.id = p_resource_id
            AND p.subject_id = p_subject_id
            AND p.is_active = true
            AND COALESCE(p.visibility, 'published') = 'published'
            AND COALESCE(p.ppt_status, 'ready') = 'ready'
            AND p.ppt_storage_path IS NOT NULL
        )
        OR EXISTS (
          SELECT 1
          FROM public.subject_video_paths t
          WHERE t.id = p_resource_id
            AND t.subject_id = p_subject_id
            AND t.is_active = true
            AND COALESCE(t.visibility, 'published') = 'published'
            AND COALESCE(t.ppt_status, 'ready') = 'ready'
            AND t.ppt_storage_path IS NOT NULL
        )
      ) INTO v_resource_ok;

      IF NOT v_resource_ok THEN
        RAISE EXCEPTION 'Teacher PPT is not available yet';
      END IF;
    ELSIF p_resource_type = 'short_notes' THEN
      SELECT EXISTS (
        SELECT 1
        FROM public.subject_note_units u
        WHERE u.id = p_resource_id
          AND u.subject_id = p_subject_id
          AND u.is_active = true
          AND u.short_notes_storage_path IS NOT NULL
      ) INTO v_resource_ok;

      IF NOT v_resource_ok THEN
        RAISE EXCEPTION 'Short notes are not available yet';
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
    resource_id
  )
  VALUES (v_uid, p_subject_id, p_resource_type, p_resource_id)
  ON CONFLICT (user_id, resource_type, resource_id) DO NOTHING;

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.toggle_resource_completion(uuid, text, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.toggle_resource_completion(uuid, text, uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.toggle_resource_completion(uuid, text, uuid) TO authenticated;

COMMIT;
