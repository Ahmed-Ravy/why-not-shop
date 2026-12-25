-- ============================================================================
-- 00008: Single-Device Sessions, Mandatory Password Flag, Audit Logs & Admin User RPCs
-- ============================================================================

-- 1. Track whether Google OAuth users have completed mandatory password setup
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS password_set_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS is_google_signup BOOLEAN NOT NULL DEFAULT FALSE;

-- Existing users already registered before this migration are considered complete
UPDATE public.profiles
SET password_set_at = COALESCE(password_set_at, created_at)
WHERE password_set_at IS NULL;

-- Update signup trigger so Google OAuth users must set a website password
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_provider TEXT := COALESCE(NEW.raw_app_meta_data->>'provider', 'email');
BEGIN
  INSERT INTO public.profiles (id, email, full_name, avatar_url, is_google_signup, password_set_at)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name', split_part(NEW.email, '@', 1)),
    NEW.raw_user_meta_data->>'avatar_url',
    (v_provider = 'google'),
    CASE WHEN v_provider = 'google' THEN NULL ELSE NOW() END
  );

  INSERT INTO public.user_roles (user_id, role)
  VALUES (NEW.id, 'customer');

  INSERT INTO public.wallets (user_id, balance, held_balance)
  VALUES (NEW.id, 0.00, 0.00);

  RETURN NEW;
END;
$$;

-- 2. Single-Device Active Sessions Table
CREATE TABLE IF NOT EXISTS public.user_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  session_token_hash TEXT NOT NULL UNIQUE,
  device_label TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked_at TIMESTAMPTZ,
  revoked_reason TEXT
);

CREATE INDEX IF NOT EXISTS idx_user_sessions_user_active
  ON public.user_sessions (user_id, is_active)
  WHERE is_active = TRUE;

ALTER TABLE public.user_sessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users view own sessions or admin views all" ON public.user_sessions;
CREATE POLICY "Users view own sessions or admin views all" ON public.user_sessions
  FOR SELECT USING (auth.uid() = user_id OR public.is_admin());

-- Enable Realtime notifications for instant cross-device logout kick
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.user_sessions;
EXCEPTION
  WHEN duplicate_object THEN NULL;
  WHEN undefined_object THEN NULL;
END $$;

-- 3. Session Management RPCs
CREATE OR REPLACE FUNCTION public.claim_active_session(
  p_token_hash TEXT,
  p_device_label TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_session_id UUID;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF p_token_hash IS NULL OR length(p_token_hash) < 32 THEN
    RAISE EXCEPTION 'Invalid session token hash';
  END IF;

  -- Invalidate ALL previous active sessions for this user (Single Device Enforcement!)
  UPDATE public.user_sessions
  SET is_active = FALSE,
      revoked_at = NOW(),
      revoked_reason = 'new_device_login'
  WHERE user_id = v_user_id
    AND is_active = TRUE
    AND session_token_hash <> p_token_hash;

  -- Insert or refresh current session
  INSERT INTO public.user_sessions (user_id, session_token_hash, device_label, is_active, last_seen_at)
  VALUES (v_user_id, p_token_hash, LEFT(COALESCE(p_device_label, 'Unknown Device'), 120), TRUE, NOW())
  ON CONFLICT (session_token_hash) DO UPDATE SET
    is_active = TRUE,
    device_label = COALESCE(EXCLUDED.device_label, public.user_sessions.device_label),
    last_seen_at = NOW(),
    revoked_at = NULL,
    revoked_reason = NULL
  RETURNING id INTO v_session_id;

  RETURN v_session_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.verify_active_session(p_token_hash TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_valid BOOLEAN;
BEGIN
  IF v_user_id IS NULL OR p_token_hash IS NULL THEN
    RETURN FALSE;
  END IF;

  UPDATE public.user_sessions
  SET last_seen_at = NOW()
  WHERE user_id = v_user_id
    AND session_token_hash = p_token_hash
    AND is_active = TRUE
  RETURNING TRUE INTO v_valid;

  RETURN COALESCE(v_valid, FALSE);
END;
$$;

CREATE OR REPLACE FUNCTION public.revoke_active_session(p_token_hash TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  UPDATE public.user_sessions
  SET is_active = FALSE,
      revoked_at = NOW(),
      revoked_reason = 'user_logout'
  WHERE user_id = auth.uid()
    AND session_token_hash = p_token_hash
    AND is_active = TRUE;
END;
$$;

CREATE OR REPLACE FUNCTION public.mark_password_set()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  UPDATE public.profiles
  SET password_set_at = NOW(),
      updated_at = NOW()
  WHERE id = auth.uid();
END;
$$;

REVOKE ALL ON FUNCTION public.claim_active_session(text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.verify_active_session(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.revoke_active_session(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mark_password_set() FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.claim_active_session(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.verify_active_session(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.revoke_active_session(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mark_password_set() TO authenticated;

-- 4. Admin Audit Logs (Append-only)
CREATE TABLE IF NOT EXISTS public.admin_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_email TEXT,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT,
  details JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_created_at
  ON public.admin_audit_logs (created_at DESC);

ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Only admin can view audit logs" ON public.admin_audit_logs;
CREATE POLICY "Only admin can view audit logs" ON public.admin_audit_logs
  FOR SELECT USING (public.is_admin());

-- 5. Admin RPCs: Search Users, Manual Balance Add, Force Logout, Order Approve/Cancel
CREATE OR REPLACE FUNCTION public.admin_search_users(p_query TEXT DEFAULT '')
RETURNS TABLE (
  id UUID,
  email TEXT,
  full_name TEXT,
  phone TEXT,
  role TEXT,
  balance NUMERIC(12, 2),
  held_balance NUMERIC(12, 2),
  order_count BIGINT,
  active_device TEXT,
  password_set_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_q TEXT := lower(btrim(COALESCE(p_query, '')));
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: Only admins can search users';
  END IF;

  RETURN QUERY
  SELECT
    p.id,
    p.email,
    p.full_name,
    p.phone,
    COALESCE(r.role, 'customer') AS role,
    COALESCE(w.balance, 0.00) AS balance,
    COALESCE(w.held_balance, 0.00) AS held_balance,
    (SELECT COUNT(*) FROM public.orders o WHERE o.user_id = p.id) AS order_count,
    (SELECT us.device_label FROM public.user_sessions us WHERE us.user_id = p.id AND us.is_active = TRUE ORDER BY us.last_seen_at DESC LIMIT 1) AS active_device,
    p.password_set_at,
    p.created_at
  FROM public.profiles p
  LEFT JOIN public.user_roles r ON r.user_id = p.id
  LEFT JOIN public.wallets w ON w.user_id = p.id
  WHERE v_q = ''
     OR lower(p.email) LIKE '%' || v_q || '%'
     OR lower(COALESCE(p.full_name, '')) LIKE '%' || v_q || '%'
  ORDER BY p.created_at DESC
  LIMIT 50;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_adjust_wallet_balance(
  p_user_id UUID,
  p_amount NUMERIC(12, 2),
  p_description TEXT DEFAULT 'Manual adjustment by Admin'
)
RETURNS NUMERIC(12, 2)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_new_balance NUMERIC(12, 2);
  v_actor_email TEXT;
  v_target_email TEXT;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: Only admins can adjust wallet balance';
  END IF;
  IF p_amount IS NULL OR p_amount = 0 THEN
    RAISE EXCEPTION 'Amount must be non-zero';
  END IF;

  SELECT email INTO v_actor_email FROM public.profiles WHERE id = auth.uid();
  SELECT email INTO v_target_email FROM public.profiles WHERE id = p_user_id;

  UPDATE public.wallets
  SET balance = balance + p_amount,
      updated_at = NOW()
  WHERE user_id = p_user_id
    AND (balance + p_amount) >= held_balance
  RETURNING balance INTO v_new_balance;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'User wallet not found or adjustment would drop balance below held funds';
  END IF;

  INSERT INTO public.wallet_transactions (user_id, type, amount, balance_after, description)
  VALUES (p_user_id, 'admin_adjustment', p_amount, v_new_balance, COALESCE(NULLIF(btrim(p_description), ''), 'Manual balance adjustment by Admin'));

  INSERT INTO public.admin_audit_logs (actor_id, actor_email, action, target_type, target_id, details)
  VALUES (
    auth.uid(),
    v_actor_email,
    'wallet_adjust',
    'user',
    p_user_id::TEXT,
    jsonb_build_object('target_email', v_target_email, 'amount', p_amount, 'new_balance', v_new_balance, 'description', p_description)
  );

  INSERT INTO public.notifications (user_id, title, body)
  VALUES (
    p_user_id,
    CASE WHEN p_amount > 0 THEN 'Balance Added by Admin' ELSE 'Balance Adjusted by Admin' END,
    ABS(p_amount) || ' BDT has been ' || CASE WHEN p_amount > 0 THEN 'added to' ELSE 'deducted from' END || ' your wallet. Note: ' || COALESCE(p_description, 'Admin adjustment')
  );

  RETURN v_new_balance;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_force_logout_user(p_user_id UUID)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_count INTEGER;
  v_actor_email TEXT;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: Only admins can force logout users';
  END IF;

  UPDATE public.user_sessions
  SET is_active = FALSE,
      revoked_at = NOW(),
      revoked_reason = 'admin_force_logout'
  WHERE user_id = p_user_id AND is_active = TRUE;

  GET DIAGNOSTICS v_count = ROW_COUNT;

  SELECT email INTO v_actor_email FROM public.profiles WHERE id = auth.uid();
  INSERT INTO public.admin_audit_logs (actor_id, actor_email, action, target_type, target_id, details)
  VALUES (auth.uid(), v_actor_email, 'force_logout', 'user', p_user_id::TEXT, jsonb_build_object('revoked_sessions', v_count));

  RETURN v_count;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_manage_order(
  p_order_id UUID,
  p_action TEXT,
  p_delivery_data TEXT DEFAULT NULL,
  p_admin_note TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_order RECORD;
  v_actor_email TEXT;
  v_new_balance NUMERIC(12, 2);
BEGIN
  IF NOT public.is_staff() THEN
    RAISE EXCEPTION 'Unauthorized: Staff access required';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found';
  END IF;

  SELECT email INTO v_actor_email FROM public.profiles WHERE id = auth.uid();

  IF p_action = 'approve' THEN
    IF v_order.status IN ('refunded', 'cancelled', 'received') THEN
      RAISE EXCEPTION 'Cannot approve order in status %', v_order.status;
    END IF;
    UPDATE public.orders
    SET status = 'processing',
        admin_note = COALESCE(p_admin_note, admin_note),
        approved_by = auth.uid(),
        approved_at = NOW()
    WHERE id = p_order_id;
  ELSIF p_action = 'complete' THEN
    IF v_order.status IN ('refunded', 'cancelled', 'received') THEN
      RAISE EXCEPTION 'Cannot complete order in status %', v_order.status;
    END IF;
    UPDATE public.orders
    SET status = 'completed',
        delivery_data = COALESCE(p_delivery_data, delivery_data),
        admin_note = COALESCE(p_admin_note, admin_note),
        approved_by = COALESCE(approved_by, auth.uid()),
        approved_at = COALESCE(approved_at, NOW())
    WHERE id = p_order_id;

    INSERT INTO public.notifications (user_id, title, body)
    VALUES (v_order.user_id, 'Order Completed!', 'Order #' || LEFT(p_order_id::TEXT, 8) || ' has been approved and delivered.');
  ELSIF p_action = 'cancel_refund' THEN
    IF NOT public.is_admin() THEN
      RAISE EXCEPTION 'Unauthorized: Only admins can cancel and refund orders';
    END IF;
    IF v_order.status IN ('refunded', 'cancelled') THEN
      RAISE EXCEPTION 'Order already refunded or cancelled';
    END IF;

    UPDATE public.orders
    SET status = 'cancelled',
        admin_note = COALESCE(p_admin_note, 'Cancelled and refunded by Admin')
    WHERE id = p_order_id;

    UPDATE public.wallets
    SET balance = balance + v_order.total_amount,
        updated_at = NOW()
    WHERE user_id = v_order.user_id
    RETURNING balance INTO v_new_balance;

    INSERT INTO public.wallet_transactions (user_id, type, amount, balance_after, reference_id, description)
    VALUES (v_order.user_id, 'refund', v_order.total_amount, v_new_balance, p_order_id, COALESCE(p_admin_note, 'Order cancelled & refunded by Admin'));

    INSERT INTO public.notifications (user_id, title, body)
    VALUES (v_order.user_id, 'Order Cancelled & Refunded', v_order.total_amount || ' BDT has been refunded to your wallet for Order #' || LEFT(p_order_id::TEXT, 8));
  ELSE
    RAISE EXCEPTION 'Invalid order action: %', p_action;
  END IF;

  INSERT INTO public.admin_audit_logs (actor_id, actor_email, action, target_type, target_id, details)
  VALUES (
    auth.uid(),
    v_actor_email,
    'order_' || p_action,
    'order',
    p_order_id::TEXT,
    jsonb_build_object('note', p_admin_note, 'amount', v_order.total_amount)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_search_users(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_adjust_wallet_balance(uuid, numeric, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_force_logout_user(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_manage_order(uuid, text, text, text) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.admin_search_users(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_adjust_wallet_balance(uuid, numeric, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_force_logout_user(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_manage_order(uuid, text, text, text) TO authenticated;
