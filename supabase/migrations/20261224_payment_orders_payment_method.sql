-- =============================================================================
-- Qoncepto Migration: Persist Payment Method on `public.payment_orders`
-- =============================================================================
-- Stores the verified payment instrument returned by Cashfree (e.g. 'UPI',
-- 'Credit Card', 'Debit Card', 'Net Banking', 'Wallet') directly on each
-- `payment_orders` row so receipts display the exact method immediately
-- without repeated gateway lookups.
-- =============================================================================

BEGIN;

ALTER TABLE public.payment_orders
  ADD COLUMN IF NOT EXISTS payment_method text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'payment_orders_payment_method_len'
      AND conrelid = 'public.payment_orders'::regclass
  ) THEN
    ALTER TABLE public.payment_orders
      ADD CONSTRAINT payment_orders_payment_method_len
      CHECK (
        payment_method IS NULL
        OR (char_length(btrim(payment_method)) BETWEEN 1 AND 64)
      );
  END IF;
END $$;

COMMIT;
