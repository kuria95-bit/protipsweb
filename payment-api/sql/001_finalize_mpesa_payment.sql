-- Run this once in Supabase SQL Editor for Pro Tipsters.
-- Prevents one M-Pesa payment from creating multiple subscriptions.
CREATE UNIQUE INDEX IF NOT EXISTS subscriptions_payment_id_unique
ON public.subscriptions (payment_id)
WHERE payment_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.finalize_mpesa_payment(
  p_payment_id UUID,
  p_receipt TEXT,
  p_amount INTEGER,
  p_phone TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_payment public.payments%ROWTYPE;
  v_duration INTEGER;
  v_started_at TIMESTAMPTZ := NOW();
BEGIN
  SELECT * INTO v_payment
  FROM public.payments
  WHERE id = p_payment_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment not found';
  END IF;

  -- A repeated successful callback is safe and does not create another subscription.
  IF v_payment.status = 'completed' THEN
    RETURN;
  END IF;

  IF v_payment.status <> 'pending' THEN
    RAISE EXCEPTION 'Payment is not pending';
  END IF;

  IF p_receipt IS NULL OR length(trim(p_receipt)) = 0
     OR p_amount IS DISTINCT FROM v_payment.amount_kes
     OR p_phone IS DISTINCT FROM v_payment.phone THEN
    RAISE EXCEPTION 'Callback details do not match pending payment';
  END IF;

  SELECT duration_days INTO v_duration
  FROM public.packages
  WHERE id = v_payment.package_id;

  IF v_duration IS NULL OR v_duration < 1 THEN
    RAISE EXCEPTION 'Package duration is invalid';
  END IF;

  INSERT INTO public.subscriptions (
    customer_id, package_id, payment_id, starts_at, expires_at, status
  )
  VALUES (
    v_payment.customer_id,
    v_payment.package_id,
    v_payment.id,
    v_started_at,
    v_started_at + make_interval(days => v_duration),
    'active'
  )
  ON CONFLICT (payment_id) WHERE payment_id IS NOT NULL DO NOTHING;

  UPDATE public.payments
  SET status = 'completed',
      mpesa_receipt = p_receipt,
      completed_at = NOW()
  WHERE id = v_payment.id;
END;
$$;

REVOKE ALL ON FUNCTION public.finalize_mpesa_payment(UUID, TEXT, INTEGER, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.finalize_mpesa_payment(UUID, TEXT, INTEGER, TEXT) TO service_role;
