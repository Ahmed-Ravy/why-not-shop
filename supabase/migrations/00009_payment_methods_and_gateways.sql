-- ============================================================================
-- 00009: Payment Methods (Admin Enable/Disable) & Automatic Gateway Ledger
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.payment_methods (
  code TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('auto', 'manual')),
  gateway_provider TEXT,
  is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  account_number TEXT,
  instructions TEXT,
  min_amount NUMERIC(12, 2) NOT NULL DEFAULT 20 CHECK (min_amount >= 1),
  max_amount NUMERIC(12, 2) NOT NULL DEFAULT 100000 CHECK (max_amount >= min_amount),
  sort_order INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_payment_methods_updated_at ON public.payment_methods;
CREATE TRIGGER trg_payment_methods_updated_at
  BEFORE UPDATE ON public.payment_methods
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.payment_methods ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public view enabled payment methods" ON public.payment_methods;
CREATE POLICY "Public view enabled payment methods" ON public.payment_methods
  FOR SELECT USING (is_enabled = TRUE OR public.is_admin());

DROP POLICY IF EXISTS "Only admin manages payment methods" ON public.payment_methods;
CREATE POLICY "Only admin manages payment methods" ON public.payment_methods
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

INSERT INTO public.payment_methods (code, display_name, mode, gateway_provider, is_enabled, account_number, instructions, min_amount, sort_order)
VALUES
  ('bkash_auto', 'bKash Auto Pay', 'auto', 'bkash_merchant', FALSE, NULL, 'Instant automatic verification via bKash Merchant API (enable after adding merchant credentials).', 20.00, 1),
  ('nagad_auto', 'Nagad Auto Pay', 'auto', 'nagad_merchant', FALSE, NULL, 'Instant automatic verification via Nagad Merchant API (enable after adding merchant credentials).', 20.00, 2),
  ('bkash', 'bKash (Manual Verify)', 'manual', NULL, TRUE, '01777777777', 'Send BDT amount (min 20 BDT) and enter the Sender Number + TrxID below.', 20.00, 3),
  ('nagad', 'Nagad (Manual Verify)', 'manual', NULL, TRUE, '01888888888', 'Send BDT amount (min 20 BDT) and enter the Sender Number + Transaction ID.', 20.00, 4),
  ('binance', 'Binance Pay', 'manual', NULL, TRUE, 'Binance Pay ID: 123456789', 'Send equivalent BDT value (min 20 BDT) and enter your Pay ID / Order ID.', 20.00, 5)
ON CONFLICT (code) DO NOTHING;

-- Automatic Payment Gateway Transactions (idempotent + duplicate TrxID blocked)
CREATE TABLE IF NOT EXISTS public.payment_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  method_code TEXT NOT NULL REFERENCES public.payment_methods(code),
  provider TEXT NOT NULL,
  invoice_id TEXT NOT NULL UNIQUE,
  transaction_ref TEXT,
  amount NUMERIC(12, 2) NOT NULL CHECK (amount >= 1),
  currency TEXT NOT NULL DEFAULT 'BDT',
  status TEXT NOT NULL DEFAULT 'initiated'
    CHECK (status IN ('initiated', 'pending', 'paid', 'failed', 'cancelled', 'expired')),
  provider_payload JSONB NOT NULL DEFAULT '{}'::JSONB,
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS payment_transactions_ref_normalized_key
  ON public.payment_transactions (lower(btrim(transaction_ref)))
  WHERE transaction_ref IS NOT NULL AND btrim(transaction_ref) <> '';

CREATE INDEX IF NOT EXISTS idx_payment_transactions_user_id
  ON public.payment_transactions (user_id);

DROP TRIGGER IF EXISTS trg_payment_transactions_updated_at ON public.payment_transactions;
CREATE TRIGGER trg_payment_transactions_updated_at
  BEFORE UPDATE ON public.payment_transactions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.payment_transactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users view own payment txns or admin views all" ON public.payment_transactions;
CREATE POLICY "Users view own payment txns or admin views all" ON public.payment_transactions
  FOR SELECT USING (auth.uid() = user_id OR public.is_admin());

-- Server-only RPC to credit wallet ONLY after gateway verification
CREATE OR REPLACE FUNCTION public.confirm_gateway_payment(
  p_invoice_id TEXT,
  p_transaction_ref TEXT,
  p_amount NUMERIC(12, 2),
  p_payload JSONB DEFAULT '{}'::JSONB
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_txn RECORD;
  v_new_balance NUMERIC(12, 2);
BEGIN
  SELECT * INTO v_txn
  FROM public.payment_transactions
  WHERE invoice_id = p_invoice_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment invoice not found: %', p_invoice_id;
  END IF;

  -- Idempotency: already credited
  IF v_txn.status = 'paid' THEN
    RETURN FALSE;
  END IF;

  IF v_txn.status NOT IN ('initiated', 'pending') THEN
    RAISE EXCEPTION 'Cannot confirm payment in status %', v_txn.status;
  END IF;

  IF p_amount < v_txn.amount THEN
    RAISE EXCEPTION 'Paid amount (%) is less than expected (%)', p_amount, v_txn.amount;
  END IF;

  UPDATE public.payment_transactions
  SET status = 'paid',
      transaction_ref = p_transaction_ref,
      provider_payload = COALESCE(p_payload, '{}'::JSONB),
      verified_at = NOW()
  WHERE id = v_txn.id;

  UPDATE public.wallets
  SET balance = balance + v_txn.amount,
      updated_at = NOW()
  WHERE user_id = v_txn.user_id
  RETURNING balance INTO v_new_balance;

  INSERT INTO public.wallet_transactions (user_id, type, amount, balance_after, reference_id, description)
  VALUES (
    v_txn.user_id,
    'deposit',
    v_txn.amount,
    v_new_balance,
    v_txn.id,
    'Auto-approved deposit via ' || v_txn.method_code || ' (TrxID: ' || p_transaction_ref || ')'
  );

  INSERT INTO public.notifications (user_id, title, body)
  VALUES (
    v_txn.user_id,
    'Balance Added Automatically',
    'Your payment of ' || v_txn.amount || ' BDT via ' || v_txn.method_code || ' has been verified and credited.'
  );

  RETURN TRUE;
END;
$$;

REVOKE ALL ON FUNCTION public.confirm_gateway_payment(text, text, numeric, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_gateway_payment(text, text, numeric, jsonb) TO service_role;

CREATE OR REPLACE FUNCTION public.admin_update_payment_method(
  p_code TEXT,
  p_is_enabled BOOLEAN,
  p_account_number TEXT DEFAULT NULL,
  p_instructions TEXT DEFAULT NULL,
  p_min_amount NUMERIC(12, 2) DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_email TEXT;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: Only admins can manage payment methods';
  END IF;

  UPDATE public.payment_methods
  SET is_enabled = p_is_enabled,
      account_number = COALESCE(p_account_number, account_number),
      instructions = COALESCE(p_instructions, instructions),
      min_amount = COALESCE(p_min_amount, min_amount)
  WHERE code = p_code;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment method not found: %', p_code;
  END IF;

  SELECT email INTO v_actor_email FROM public.profiles WHERE id = auth.uid();
  INSERT INTO public.admin_audit_logs (actor_id, actor_email, action, target_type, target_id, details)
  VALUES (
    auth.uid(),
    v_actor_email,
    'payment_method_updated',
    'payment_method',
    p_code,
    jsonb_build_object('is_enabled', p_is_enabled, 'min_amount', p_min_amount)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_payment_method(text, boolean, text, text, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_payment_method(text, boolean, text, text, numeric) TO authenticated;
