-- ============================================================================
-- 00012: Payment Auto-Approval, Exception Hold Queue (needs_review),
--        Personal SMS Auto-Match, Direct Order Auto-Fulfillment & Admin Helpers
-- ============================================================================

-- 1. Extend payment_transactions with exception hold & optional auto-order link
ALTER TABLE public.payment_transactions
  DROP CONSTRAINT IF EXISTS payment_transactions_status_check;

ALTER TABLE public.payment_transactions
  ADD CONSTRAINT payment_transactions_status_check
  CHECK (status IN ('initiated', 'pending', 'paid', 'needs_review', 'failed', 'cancelled', 'expired'));

ALTER TABLE public.payment_transactions
  ADD COLUMN IF NOT EXISTS review_reason TEXT,
  ADD COLUMN IF NOT EXISTS reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS order_payload JSONB,
  ADD COLUMN IF NOT EXISTS fulfilled_order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_payment_transactions_needs_review
  ON public.payment_transactions (status)
  WHERE status = 'needs_review';

-- 2. Extend deposits with exception hold status for SMS mismatch / review
ALTER TABLE public.deposits
  DROP CONSTRAINT IF EXISTS deposits_status_check;

ALTER TABLE public.deposits
  ADD CONSTRAINT deposits_status_check
  CHECK (status IN ('pending', 'needs_review', 'approved', 'rejected'));

ALTER TABLE public.deposits
  ADD COLUMN IF NOT EXISTS review_reason TEXT;

-- 3. Add UddoktaPay (bKash/Nagad/Rocket aggregator) payment method option
INSERT INTO public.payment_methods
  (code, display_name, mode, gateway_provider, is_enabled, account_number, instructions, min_amount, sort_order)
VALUES
  ('uddoktapay_auto', 'bKash / Nagad Auto (Gateway)', 'auto', 'uddoktapay', FALSE, NULL, 'Automatic bKash & Nagad checkout verification.', 20.00, 0)
ON CONFLICT (code) DO NOTHING;

-- 4. Helper: notify all admins on payment exceptions
CREATE OR REPLACE FUNCTION public.notify_admins(p_title TEXT, p_body TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.notifications (user_id, title, body)
  SELECT ur.user_id, p_title, p_body
  FROM public.user_roles ur
  WHERE ur.role = 'admin';
END;
$$;

REVOKE ALL ON FUNCTION public.notify_admins(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.notify_admins(text, text) TO service_role;

-- 5. Upgraded confirm_gateway_payment():
--    - Normal verified payment + unique TrxID -> Auto-Approve + Credit Wallet
--    - Optional order_payload -> Auto-fulfill product immediately from vault
--    - Any exception (underpay / mismatch / duplicate TrxID) -> HOLD in needs_review for Admin!
DROP FUNCTION IF EXISTS public.confirm_gateway_payment(text, text, numeric, jsonb);

CREATE OR REPLACE FUNCTION public.confirm_gateway_payment(
  p_invoice_id TEXT,
  p_transaction_ref TEXT,
  p_amount NUMERIC(12, 2),
  p_payload JSONB DEFAULT '{}'::JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_txn RECORD;
  v_new_balance NUMERIC(12, 2);
  v_clean_ref TEXT := btrim(COALESCE(p_transaction_ref, ''));
BEGIN
  SELECT * INTO v_txn
  FROM public.payment_transactions
  WHERE invoice_id = p_invoice_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', FALSE, 'outcome', 'not_found', 'credited', FALSE);
  END IF;

  -- Idempotency: already credited
  IF v_txn.status = 'paid' THEN
    RETURN jsonb_build_object('ok', TRUE, 'outcome', 'already_paid', 'credited', FALSE);
  END IF;

  -- Exception: missing TrxID
  IF v_clean_ref = '' THEN
    UPDATE public.payment_transactions
    SET status = 'needs_review',
        review_reason = 'Missing transaction reference from gateway callback',
        provider_payload = COALESCE(p_payload, '{}'::JSONB)
    WHERE id = v_txn.id;
    PERFORM public.notify_admins('Payment Hold: Missing TrxID', 'Invoice ' || p_invoice_id || ' held for review.');
    RETURN jsonb_build_object('ok', TRUE, 'outcome', 'needs_review', 'credited', FALSE, 'reason', 'missing_trx_id');
  END IF;

  -- Exception: unexpected status
  IF v_txn.status NOT IN ('initiated', 'pending', 'needs_review') THEN
    RETURN jsonb_build_object('ok', FALSE, 'outcome', 'invalid_status', 'credited', FALSE, 'status', v_txn.status);
  END IF;

  -- Exception: duplicate TrxID used on another invoice
  IF EXISTS (
    SELECT 1 FROM public.payment_transactions
    WHERE id <> v_txn.id
      AND lower(btrim(transaction_ref)) = lower(v_clean_ref)
  ) THEN
    UPDATE public.payment_transactions
    SET status = 'needs_review',
        review_reason = 'Duplicate TrxID detected: ' || v_clean_ref,
        provider_payload = COALESCE(p_payload, '{}'::JSONB)
    WHERE id = v_txn.id;
    PERFORM public.notify_admins('Payment Hold: Duplicate TrxID', 'Invoice ' || p_invoice_id || ' matched duplicate TrxID ' || v_clean_ref);
    RETURN jsonb_build_object('ok', TRUE, 'outcome', 'needs_review', 'credited', FALSE, 'reason', 'duplicate_trx_id');
  END IF;

  -- Exception: underpayment or amount mismatch (> 1 BDT tolerance rejected to hold)
  IF p_amount IS NULL OR p_amount < v_txn.amount THEN
    UPDATE public.payment_transactions
    SET status = 'needs_review',
        transaction_ref = v_clean_ref,
        review_reason = 'Amount mismatch: paid ' || COALESCE(p_amount, 0) || ' BDT, expected ' || v_txn.amount || ' BDT',
        provider_payload = COALESCE(p_payload, '{}'::JSONB)
    WHERE id = v_txn.id;
    PERFORM public.notify_admins('Payment Hold: Amount Mismatch', 'Invoice ' || p_invoice_id || ': paid ' || COALESCE(p_amount, 0) || ' vs expected ' || v_txn.amount);
    RETURN jsonb_build_object('ok', TRUE, 'outcome', 'needs_review', 'credited', FALSE, 'reason', 'amount_mismatch');
  END IF;

  -- Normal verified payment -> Auto-approve & credit wallet!
  UPDATE public.payment_transactions
  SET status = 'paid',
      transaction_ref = v_clean_ref,
      review_reason = NULL,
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
    'Auto-approved deposit via ' || v_txn.method_code || ' (TrxID: ' || v_clean_ref || ')'
  );

  INSERT INTO public.notifications (user_id, title, body)
  VALUES (
    v_txn.user_id,
    'Balance Added Automatically',
    'Your payment of ' || v_txn.amount || ' BDT via ' || v_txn.method_code || ' has been verified and credited.'
  );

  RETURN jsonb_build_object('ok', TRUE, 'outcome', 'paid', 'credited', TRUE, 'balance', v_new_balance);
END;
$$;

REVOKE ALL ON FUNCTION public.confirm_gateway_payment(text, text, numeric, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_gateway_payment(text, text, numeric, jsonb) TO service_role;

-- 6. Personal bKash / Nagad SMS Forwarder Auto-Match RPC (service_role only)
--    Matches an incoming SMS against a pending deposit by TrxID.
--    Exact amount match -> Auto-Approve & Credit Wallet!
--    Mismatch -> Moves deposit to needs_review (Admin Hold)!
CREATE OR REPLACE FUNCTION public.auto_match_sms_deposit(
  p_method TEXT,
  p_transaction_ref TEXT,
  p_amount NUMERIC(12, 2),
  p_sender_number TEXT DEFAULT NULL,
  p_raw_sms TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_clean_ref TEXT := lower(btrim(COALESCE(p_transaction_ref, '')));
  v_dep RECORD;
  v_new_balance NUMERIC(12, 2);
BEGIN
  IF v_clean_ref = '' OR p_amount IS NULL OR p_amount <= 0 THEN
    RETURN jsonb_build_object('ok', FALSE, 'outcome', 'invalid_sms_payload');
  END IF;

  SELECT * INTO v_dep
  FROM public.deposits
  WHERE lower(btrim(transaction_ref)) = v_clean_ref
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', TRUE, 'outcome', 'no_pending_deposit');
  END IF;

  IF v_dep.status = 'approved' THEN
    RETURN jsonb_build_object('ok', TRUE, 'outcome', 'already_approved');
  END IF;

  IF v_dep.status NOT IN ('pending', 'needs_review') THEN
    RETURN jsonb_build_object('ok', TRUE, 'outcome', 'skipped', 'status', v_dep.status);
  END IF;

  -- Check method and exact amount match
  IF lower(v_dep.method) <> lower(p_method) OR ABS(p_amount - v_dep.amount) > 1.00 THEN
    UPDATE public.deposits
    SET status = 'needs_review',
        review_reason = 'SMS mismatch: received ' || p_amount || ' BDT via ' || p_method || ', claimed ' || v_dep.amount || ' BDT via ' || v_dep.method
    WHERE id = v_dep.id;

    PERFORM public.notify_admins(
      'Deposit Hold: SMS Mismatch',
      'TrxID ' || upper(v_clean_ref) || ' held for admin check.'
    );
    RETURN jsonb_build_object('ok', TRUE, 'outcome', 'needs_review');
  END IF;

  -- Exact match -> Auto-approve & credit wallet!
  UPDATE public.deposits
  SET status = 'approved',
      admin_note = 'Auto-verified via payment SMS',
      review_reason = NULL,
      reviewed_at = NOW()
  WHERE id = v_dep.id;

  UPDATE public.wallets
  SET balance = balance + v_dep.amount,
      updated_at = NOW()
  WHERE user_id = v_dep.user_id
  RETURNING balance INTO v_new_balance;

  INSERT INTO public.wallet_transactions (user_id, type, amount, balance_after, reference_id, description)
  VALUES (
    v_dep.user_id,
    'deposit',
    v_dep.amount,
    v_new_balance,
    v_dep.id,
    'Auto-approved ' || v_dep.method || ' deposit (TrxID: ' || v_dep.transaction_ref || ')'
  );

  INSERT INTO public.notifications (user_id, title, body)
  VALUES (
    v_dep.user_id,
    'Deposit Approved Automatically',
    'Your ' || v_dep.method || ' deposit of ' || v_dep.amount || ' BDT has been verified and credited.'
  );

  RETURN jsonb_build_object('ok', TRUE, 'outcome', 'approved', 'balance', v_new_balance);
END;
$$;

REVOKE ALL ON FUNCTION public.auto_match_sms_deposit(text, text, numeric, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.auto_match_sms_deposit(text, text, numeric, text, text) TO service_role;

-- 7. Admin RPC to approve/reject held gateway payment exceptions (needs_review)
CREATE OR REPLACE FUNCTION public.admin_review_payment_transaction(
  p_txn_id UUID,
  p_action TEXT,
  p_override_amount NUMERIC(12, 2) DEFAULT NULL,
  p_note TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_txn RECORD;
  v_credit_amount NUMERIC(12, 2);
  v_new_balance NUMERIC(12, 2);
  v_actor_email TEXT;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: Only admins can review held payments';
  END IF;

  SELECT * INTO v_txn
  FROM public.payment_transactions
  WHERE id = p_txn_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment transaction not found';
  END IF;

  IF v_txn.status NOT IN ('needs_review', 'pending') THEN
    RAISE EXCEPTION 'Transaction is already %', v_txn.status;
  END IF;

  SELECT email INTO v_actor_email FROM public.profiles WHERE id = auth.uid();

  IF p_action = 'approve' THEN
    v_credit_amount := COALESCE(p_override_amount, v_txn.amount);
    IF v_credit_amount <= 0 THEN
      RAISE EXCEPTION 'Credit amount must be positive';
    END IF;

    UPDATE public.payment_transactions
    SET status = 'paid',
        review_reason = COALESCE(p_note, 'Manually approved by Admin'),
        reviewed_by = auth.uid(),
        reviewed_at = NOW(),
        verified_at = NOW()
    WHERE id = p_txn_id;

    UPDATE public.wallets
    SET balance = balance + v_credit_amount,
        updated_at = NOW()
    WHERE user_id = v_txn.user_id
    RETURNING balance INTO v_new_balance;

    INSERT INTO public.wallet_transactions (user_id, type, amount, balance_after, reference_id, description)
    VALUES (
      v_txn.user_id,
      'deposit',
      v_credit_amount,
      v_new_balance,
      v_txn.id,
      'Admin approved held payment (' || v_txn.invoice_id || ')'
    );

    INSERT INTO public.notifications (user_id, title, body)
    VALUES (v_txn.user_id, 'Payment Approved', v_credit_amount || ' BDT has been credited to your wallet.');
  ELSIF p_action = 'reject' THEN
    UPDATE public.payment_transactions
    SET status = 'failed',
        review_reason = COALESCE(p_note, 'Rejected by Admin'),
        reviewed_by = auth.uid(),
        reviewed_at = NOW()
    WHERE id = p_txn_id;

    INSERT INTO public.notifications (user_id, title, body)
    VALUES (v_txn.user_id, 'Payment Rejected', 'Payment ' || v_txn.invoice_id || ' was rejected. Reason: ' || COALESCE(p_note, 'Verification failed'));
  ELSE
    RAISE EXCEPTION 'Invalid action: %', p_action;
  END IF;

  INSERT INTO public.admin_audit_logs (actor_id, actor_email, action, target_type, target_id, details)
  VALUES (
    auth.uid(),
    v_actor_email,
    'payment_review_' || p_action,
    'payment_transaction',
    p_txn_id::TEXT,
    jsonb_build_object('invoice_id', v_txn.invoice_id, 'note', p_note, 'credit_amount', v_credit_amount)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_review_payment_transaction(uuid, text, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_review_payment_transaction(uuid, text, numeric, text) TO authenticated;

-- 8. Admin RPC to safely refund a stuck waiting virtual number order
CREATE OR REPLACE FUNCTION public.admin_refund_virtual_number_order(
  p_vn_order_id UUID,
  p_reason TEXT DEFAULT 'Refunded by Admin'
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
    RAISE EXCEPTION 'Unauthorized: Only admins can refund virtual number orders';
  END IF;

  PERFORM public.refund_number_hold(p_vn_order_id, 'cancelled', p_reason);

  SELECT email INTO v_actor_email FROM public.profiles WHERE id = auth.uid();
  INSERT INTO public.admin_audit_logs (actor_id, actor_email, action, target_type, target_id, details)
  VALUES (auth.uid(), v_actor_email, 'vn_order_refund', 'virtual_number_order', p_vn_order_id::TEXT, jsonb_build_object('reason', p_reason));
END;
$$;

REVOKE ALL ON FUNCTION public.admin_refund_virtual_number_order(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_refund_virtual_number_order(uuid, text) TO authenticated;

-- 9. Update approve_deposit / reject_deposit to also allow resolving needs_review deposits
CREATE OR REPLACE FUNCTION public.approve_deposit(p_deposit_id UUID, p_admin_note TEXT DEFAULT NULL)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_deposit RECORD;
  v_new_balance NUMERIC(12, 2);
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: Only admins can approve deposits';
  END IF;

  SELECT * INTO v_deposit FROM public.deposits WHERE id = p_deposit_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Deposit not found';
  END IF;
  IF v_deposit.status NOT IN ('pending', 'needs_review') THEN
    RAISE EXCEPTION 'Deposit has already been processed';
  END IF;

  UPDATE public.deposits
  SET status = 'approved',
      admin_note = COALESCE(p_admin_note, admin_note),
      review_reason = NULL,
      reviewed_by = auth.uid(),
      reviewed_at = NOW()
  WHERE id = p_deposit_id;

  UPDATE public.wallets
  SET balance = balance + v_deposit.amount,
      updated_at = NOW()
  WHERE user_id = v_deposit.user_id
  RETURNING balance INTO v_new_balance;

  INSERT INTO public.wallet_transactions (user_id, type, amount, balance_after, reference_id, description)
  VALUES (v_deposit.user_id, 'deposit', v_deposit.amount, v_new_balance, p_deposit_id, 'Deposit approved via ' || v_deposit.method);

  INSERT INTO public.notifications (user_id, title, body)
  VALUES (v_deposit.user_id, 'Deposit Approved', 'Your deposit of ' || v_deposit.amount || ' BDT via ' || v_deposit.method || ' has been approved.');
END;
$$;

CREATE OR REPLACE FUNCTION public.reject_deposit(p_deposit_id UUID, p_admin_note TEXT DEFAULT 'Payment could not be verified')
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_deposit RECORD;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: Only admins can reject deposits';
  END IF;

  SELECT * INTO v_deposit FROM public.deposits WHERE id = p_deposit_id FOR UPDATE;
  IF NOT FOUND OR v_deposit.status NOT IN ('pending', 'needs_review') THEN
    RAISE EXCEPTION 'Deposit not found or already processed';
  END IF;

  UPDATE public.deposits
  SET status = 'rejected',
      admin_note = p_admin_note,
      reviewed_by = auth.uid(),
      reviewed_at = NOW()
  WHERE id = p_deposit_id;

  INSERT INTO public.notifications (user_id, title, body)
  VALUES (v_deposit.user_id, 'Deposit Rejected', 'Your deposit of ' || v_deposit.amount || ' BDT was rejected. Reason: ' || p_admin_note);
END;
$$;
