-- =============================================================================
-- Qoncepto Migration: Payment Fulfillment & Broadcast RLS Security Hardening
-- =============================================================================
-- 1. Revokes direct browser PostgREST SELECT on `public.payment_orders`
--    (prevents `payment_session_id` / gateway metadata exposure; billing reads
--    flow exclusively through server-side `getStudentBillingHistoryAction`).
-- 2. Hardens `public.fulfill_payment_order()` with strict `provider_env`
--    isolation, mandatory non-empty `provider_payment_id`, and cancelled-order guard.
-- 3. Scopes `batch_update_broadcasts_select_purchased` RLS by `university_id`,
--    `course_id`, and `department_id` (using `(select auth.uid())`).
-- =============================================================================

BEGIN;

-- 1. Zero-Trust Lockdown on `public.payment_orders` (service-role only)
DROP POLICY IF EXISTS payment_orders_select_own ON public.payment_orders;
REVOKE ALL ON TABLE public.payment_orders FROM PUBLIC;
REVOKE ALL ON TABLE public.payment_orders FROM anon;
REVOKE ALL ON TABLE public.payment_orders FROM authenticated;

-- 2. Hardened Atomic Fulfillment RPC (replaces 4-arg overload cleanly)
DROP FUNCTION IF EXISTS public.fulfill_payment_order(text, text, integer, text);

CREATE OR REPLACE FUNCTION public.fulfill_payment_order(
  p_merchant_order_id     text,
  p_provider_payment_id   text,
  p_verified_amount_paise integer,
  p_verified_currency     text,
  p_expected_provider_env text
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
  v_payment_id  text := NULLIF(btrim(COALESCE(p_provider_payment_id, '')), '');
  v_env         text := lower(btrim(COALESCE(p_expected_provider_env, '')));
BEGIN
  IF p_merchant_order_id IS NULL OR btrim(p_merchant_order_id) = '' THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_order_id');
  END IF;

  IF v_payment_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'missing_payment_id');
  END IF;

  IF v_env NOT IN ('sandbox', 'production') THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_provider_env');
  END IF;

  SELECT *
  INTO v_order
  FROM public.payment_orders
  WHERE merchant_order_id = p_merchant_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'order_not_found');
  END IF;

  IF v_order.provider_env <> v_env THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'environment_mismatch');
  END IF;

  IF v_order.status = 'cancelled' THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'order_cancelled');
  END IF;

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
  IF EXISTS (
    SELECT 1
    FROM public.payment_orders po
    WHERE po.provider_payment_id = v_payment_id
      AND po.id <> v_order.id
  ) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'payment_id_replayed');
  END IF;

  UPDATE public.payment_orders
  SET
    status = 'paid',
    provider_payment_id = v_payment_id,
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

REVOKE ALL ON FUNCTION public.fulfill_payment_order(text, text, integer, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.fulfill_payment_order(text, text, integer, text, text) FROM anon;
REVOKE ALL ON FUNCTION public.fulfill_payment_order(text, text, integer, text, text) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.fulfill_payment_order(text, text, integer, text, text) TO service_role;

-- 3. Scope `batch_update_broadcasts` RLS by university, course & pinned department
DROP POLICY IF EXISTS batch_update_broadcasts_select_purchased ON public.batch_update_broadcasts;
CREATE POLICY batch_update_broadcasts_select_purchased
  ON public.batch_update_broadcasts
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.user_entitlements e
      JOIN public.curriculum_subjects cs
        ON cs.subject_id = batch_update_broadcasts.subject_id
       AND cs.is_active = true
      WHERE e.user_id = (select auth.uid())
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
          e.subject_id = batch_update_broadcasts.subject_id
          OR e.semester_number = batch_update_broadcasts.semester_number
          OR batch_update_broadcasts.semester_number = ANY(e.semester_numbers)
        )
    )
  );

COMMIT;
