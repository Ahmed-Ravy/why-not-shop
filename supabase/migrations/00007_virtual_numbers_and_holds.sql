-- ============================================================================
-- 00007: Virtual Numbers, Wallet Holds, Pay-per-Success & Upgraded Order RPC
-- ============================================================================

-- 1. Add held_balance to wallets for Pay-per-Success Virtual Number holds
ALTER TABLE public.wallets
  ADD COLUMN IF NOT EXISTS held_balance NUMERIC(12, 2) NOT NULL DEFAULT 0.00;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'wallets_held_balance_check'
  ) THEN
    ALTER TABLE public.wallets
      ADD CONSTRAINT wallets_held_balance_check
      CHECK (held_balance >= 0 AND held_balance <= balance);
  END IF;
END $$;

-- Extend wallet_transactions types for hold / capture / release
ALTER TABLE public.wallet_transactions
  DROP CONSTRAINT IF EXISTS wallet_transactions_type_check;
ALTER TABLE public.wallet_transactions
  ADD CONSTRAINT wallet_transactions_type_check
  CHECK (type IN ('deposit', 'order_payment', 'refund', 'admin_adjustment', 'hold', 'hold_capture', 'hold_release'));

-- 2. Virtual Number Services (Admin controls per-country selling price & service charge)
CREATE TABLE IF NOT EXISTS public.virtual_number_services (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider TEXT NOT NULL DEFAULT 'grizzlysms' CHECK (provider IN ('grizzlysms', 'smspinverify')),
  country_code TEXT NOT NULL,
  country_name TEXT NOT NULL,
  service_code TEXT NOT NULL DEFAULT 'wa',
  service_name TEXT NOT NULL DEFAULT 'WhatsApp',
  provider_cost NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (provider_cost >= 0),
  selling_price NUMERIC(12, 2) NOT NULL CHECK (selling_price >= 0),
  service_charge NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (service_charge >= 0),
  timeout_seconds INTEGER NOT NULL DEFAULT 900 CHECK (timeout_seconds BETWEEN 120 AND 3600),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (provider, country_code, service_code)
);

DROP TRIGGER IF EXISTS trg_vn_services_updated_at ON public.virtual_number_services;
CREATE TRIGGER trg_vn_services_updated_at
  BEFORE UPDATE ON public.virtual_number_services
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.virtual_number_services ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public view active vn services" ON public.virtual_number_services;
CREATE POLICY "Public view active vn services" ON public.virtual_number_services
  FOR SELECT USING (is_active = TRUE OR public.is_admin());

DROP POLICY IF EXISTS "Only admin manages vn services" ON public.virtual_number_services;
CREATE POLICY "Only admin manages vn services" ON public.virtual_number_services
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Public view hiding provider_cost from customers
CREATE OR REPLACE VIEW public.public_virtual_number_services AS
SELECT
  id,
  provider,
  country_code,
  country_name,
  service_code,
  service_name,
  selling_price,
  service_charge,
  (selling_price + service_charge) AS total_price,
  timeout_seconds,
  is_active,
  sort_order
FROM public.virtual_number_services
WHERE is_active = TRUE;

GRANT SELECT ON public.public_virtual_number_services TO anon, authenticated;

-- Seed initial WhatsApp countries (GrizzlySMS country IDs)
INSERT INTO public.virtual_number_services
  (provider, country_code, country_name, service_code, service_name, provider_cost, selling_price, service_charge, timeout_seconds, sort_order, is_active)
VALUES
  ('grizzlysms', '6', 'Indonesia', 'wa', 'WhatsApp', 40.00, 70.00, 10.00, 900, 1, TRUE),
  ('grizzlysms', '22', 'India', 'wa', 'WhatsApp', 55.00, 90.00, 10.00, 900, 2, TRUE),
  ('grizzlysms', '60', 'Bangladesh', 'wa', 'WhatsApp', 50.00, 80.00, 10.00, 900, 3, TRUE),
  ('grizzlysms', '187', 'United States', 'wa', 'WhatsApp', 80.00, 130.00, 15.00, 900, 4, TRUE),
  ('grizzlysms', '16', 'United Kingdom', 'wa', 'WhatsApp', 90.00, 145.00, 15.00, 900, 5, TRUE),
  ('grizzlysms', '4', 'Philippines', 'wa', 'WhatsApp', 45.00, 75.00, 10.00, 900, 6, TRUE)
ON CONFLICT (provider, country_code, service_code) DO NOTHING;

-- 3. Virtual Number Orders (Full OTP status, payment status & refund tracking)
CREATE TABLE IF NOT EXISTS public.virtual_number_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  service_id UUID REFERENCES public.virtual_number_services(id) ON DELETE SET NULL,
  provider TEXT NOT NULL DEFAULT 'grizzlysms',
  provider_activation_id TEXT,
  phone_number TEXT,
  country_name TEXT NOT NULL,
  service_name TEXT NOT NULL,
  selling_price NUMERIC(12, 2) NOT NULL CHECK (selling_price >= 0),
  service_charge NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (service_charge >= 0),
  amount_total NUMERIC(12, 2) NOT NULL CHECK (amount_total >= 0),
  provider_cost NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (provider_cost >= 0),
  held_amount NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (held_amount >= 0),
  otp_code TEXT,
  otp_status TEXT NOT NULL DEFAULT 'waiting'
    CHECK (otp_status IN ('waiting', 'received', 'cancelled', 'expired', 'failed')),
  payment_status TEXT NOT NULL DEFAULT 'held'
    CHECK (payment_status IN ('held', 'captured', 'refunded')),
  refund_reason TEXT,
  idempotency_key TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  otp_received_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_vn_orders_user_id ON public.virtual_number_orders (user_id);
CREATE INDEX IF NOT EXISTS idx_vn_orders_waiting ON public.virtual_number_orders (otp_status, expires_at)
  WHERE otp_status = 'waiting';

DROP TRIGGER IF EXISTS trg_vn_orders_updated_at ON public.virtual_number_orders;
CREATE TRIGGER trg_vn_orders_updated_at
  BEFORE UPDATE ON public.virtual_number_orders
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.virtual_number_orders ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users view own vn orders or staff views all" ON public.virtual_number_orders;
CREATE POLICY "Users view own vn orders or staff views all" ON public.virtual_number_orders
  FOR SELECT USING (auth.uid() = user_id OR public.is_staff());

-- 4. Upgraded atomic place_wallet_order RPC
-- Supports: held_balance check, duplicate product aggregation, variants,
-- required customer_input (e.g. own Gmail), and FOR UPDATE SKIP LOCKED vault auto-delivery.
CREATE OR REPLACE FUNCTION public.place_wallet_order(
  p_items JSONB,
  p_customer_note TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_agg RECORD;
  v_product RECORD;
  v_variant RECORD;
  v_inv RECORD;
  v_unit_price NUMERIC(12, 2);
  v_unit_cost NUMERIC(12, 2);
  v_variant_name TEXT;
  v_total NUMERIC(12, 2) := 0;
  v_new_balance NUMERIC(12, 2);
  v_order_id UUID;
  v_order_item_id UUID;
  v_avail_stock INTEGER;
  v_all_auto BOOLEAN := TRUE;
  v_any_auto BOOLEAN := FALSE;
  v_delivered_chunks TEXT[] := ARRAY[]::TEXT[];
  v_item_delivered TEXT;
  v_item_chunks TEXT[];
  v_i INTEGER;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Cart is empty';
  END IF;

  -- Aggregate quantities by (product_id, variant_id) to prevent duplicate-line overdrafts
  FOR v_agg IN
    SELECT
      (elem->>'product_id')::UUID AS product_id,
      NULLIF(elem->>'variant_id', '')::UUID AS variant_id,
      SUM((elem->>'quantity')::INTEGER)::INTEGER AS quantity,
      string_agg(NULLIF(btrim(elem->>'customer_input'), ''), ', ') AS customer_input
    FROM jsonb_array_elements(p_items) AS elem
    GROUP BY (elem->>'product_id')::UUID, NULLIF(elem->>'variant_id', '')::UUID
  LOOP
    IF v_agg.quantity IS NULL OR v_agg.quantity <= 0 THEN
      RAISE EXCEPTION 'Invalid item quantity';
    END IF;

    SELECT * INTO v_product
    FROM public.products
    WHERE id = v_agg.product_id AND is_active = TRUE
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Product unavailable';
    END IF;

    IF v_product.requires_customer_input AND (v_agg.customer_input IS NULL OR btrim(v_agg.customer_input) = '') THEN
      RAISE EXCEPTION 'Please provide % for %', COALESCE(v_product.customer_input_label, 'required info'), v_product.title;
    END IF;

    v_unit_price := v_product.price;
    v_unit_cost := v_product.purchase_cost;
    v_variant_name := NULL;

    IF v_agg.variant_id IS NOT NULL THEN
      SELECT * INTO v_variant
      FROM public.product_variants
      WHERE id = v_agg.variant_id AND product_id = v_product.id AND is_active = TRUE
      FOR UPDATE;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Selected duration/variant is unavailable for %', v_product.title;
      END IF;

      v_unit_price := v_variant.price;
      v_unit_cost := v_variant.purchase_cost;
      v_variant_name := v_variant.name;
    END IF;

    IF v_product.delivery_mode IN ('auto_stock', 'auto_sheet') THEN
      SELECT COUNT(*)::INTEGER INTO v_avail_stock
      FROM public.digital_inventory di
      WHERE di.product_id = v_product.id
        AND (
          (v_agg.variant_id IS NULL AND di.variant_id IS NULL)
          OR di.variant_id = v_agg.variant_id
        )
        AND di.status = 'available';

      IF v_avail_stock < v_agg.quantity THEN
        RAISE EXCEPTION 'Insufficient stock for % (%)', v_product.title, COALESCE(v_variant_name, 'standard');
      END IF;
      v_any_auto := TRUE;
    ELSE
      IF v_agg.variant_id IS NOT NULL THEN
        IF v_variant.stock < v_agg.quantity THEN
          RAISE EXCEPTION 'Insufficient stock for % (%)', v_product.title, v_variant_name;
        END IF;
      ELSE
        IF v_product.stock < v_agg.quantity THEN
          RAISE EXCEPTION 'Insufficient stock for %', v_product.title;
        END IF;
      END IF;
      v_all_auto := FALSE;
    END IF;

    v_total := v_total + (v_unit_price * v_agg.quantity);
  END LOOP;

  -- Deduct from AVAILABLE balance (balance - held_balance) atomically
  UPDATE public.wallets
  SET balance = balance - v_total,
      updated_at = NOW()
  WHERE user_id = v_user_id
    AND (balance - held_balance) >= v_total
  RETURNING balance INTO v_new_balance;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Insufficient available wallet balance';
  END IF;

  INSERT INTO public.orders (user_id, total_amount, status, customer_note, order_type, delivery_mode)
  VALUES (
    v_user_id,
    v_total,
    CASE WHEN v_all_auto AND v_any_auto THEN 'completed' ELSE 'pending' END,
    p_customer_note,
    'product',
    CASE
      WHEN v_all_auto AND v_any_auto THEN 'auto_stock'
      WHEN v_any_auto THEN 'mixed'
      ELSE 'manual'
    END
  )
  RETURNING id INTO v_order_id;

  -- Claim inventory / decrement stock & insert order items
  FOR v_agg IN
    SELECT
      (elem->>'product_id')::UUID AS product_id,
      NULLIF(elem->>'variant_id', '')::UUID AS variant_id,
      SUM((elem->>'quantity')::INTEGER)::INTEGER AS quantity,
      string_agg(NULLIF(btrim(elem->>'customer_input'), ''), ', ') AS customer_input
    FROM jsonb_array_elements(p_items) AS elem
    GROUP BY (elem->>'product_id')::UUID, NULLIF(elem->>'variant_id', '')::UUID
  LOOP
    SELECT * INTO v_product FROM public.products WHERE id = v_agg.product_id;
    v_unit_price := v_product.price;
    v_unit_cost := v_product.purchase_cost;
    v_variant_name := NULL;

    IF v_agg.variant_id IS NOT NULL THEN
      SELECT * INTO v_variant FROM public.product_variants WHERE id = v_agg.variant_id;
      v_unit_price := v_variant.price;
      v_unit_cost := v_variant.purchase_cost;
      v_variant_name := v_variant.name;
    END IF;

    INSERT INTO public.order_items (
      order_id, product_id, variant_id, product_title, variant_name,
      quantity, unit_price, purchase_cost_snapshot, customer_input
    )
    VALUES (
      v_order_id, v_product.id, v_agg.variant_id, v_product.title, v_variant_name,
      v_agg.quantity, v_unit_price, v_unit_cost, v_agg.customer_input
    )
    RETURNING id INTO v_order_item_id;

    IF v_product.delivery_mode IN ('auto_stock', 'auto_sheet') THEN
      v_item_chunks := ARRAY[]::TEXT[];
      FOR v_i IN 1..v_agg.quantity LOOP
        SELECT * INTO v_inv
        FROM public.digital_inventory di
        WHERE di.product_id = v_product.id
          AND (
            (v_agg.variant_id IS NULL AND di.variant_id IS NULL)
            OR di.variant_id = v_agg.variant_id
          )
          AND di.status = 'available'
        ORDER BY di.created_at ASC
        FOR UPDATE SKIP LOCKED
        LIMIT 1;

        IF NOT FOUND THEN
          RAISE EXCEPTION 'Stock exhausted while allocating %', v_product.title;
        END IF;

        UPDATE public.digital_inventory
        SET status = 'sold',
            sheet_sync_status = CASE
              WHEN v_product.delivery_mode = 'auto_sheet' AND source = 'google_sheets' THEN 'pending_delete'
              ELSE sheet_sync_status
            END,
            assigned_order_id = v_order_id,
            assigned_order_item_id = v_order_item_id,
            sold_at = NOW()
        WHERE id = v_inv.id;

        v_item_chunks := array_append(v_item_chunks, v_inv.raw_line);
      END LOOP;

      v_item_delivered := array_to_string(v_item_chunks, E'\n');
      UPDATE public.order_items
      SET delivered_data = v_item_delivered
      WHERE id = v_order_item_id;

      v_delivered_chunks := array_append(
        v_delivered_chunks,
        v_product.title || COALESCE(' (' || v_variant_name || ')', '') || E':\n' || v_item_delivered
      );
    ELSE
      IF v_agg.variant_id IS NOT NULL THEN
        UPDATE public.product_variants SET stock = stock - v_agg.quantity WHERE id = v_agg.variant_id;
      ELSE
        UPDATE public.products SET stock = stock - v_agg.quantity WHERE id = v_product.id;
      END IF;
    END IF;
  END LOOP;

  IF array_length(v_delivered_chunks, 1) > 0 THEN
    UPDATE public.orders
    SET delivery_data = array_to_string(v_delivered_chunks, E'\n\n')
    WHERE id = v_order_id;
  END IF;

  INSERT INTO public.wallet_transactions (user_id, type, amount, balance_after, reference_id, description)
  VALUES (v_user_id, 'order_payment', -v_total, v_new_balance, v_order_id, 'Payment for Order #' || LEFT(v_order_id::TEXT, 8));

  INSERT INTO public.notifications (user_id, title, body)
  VALUES (
    v_user_id,
    CASE WHEN v_all_auto AND v_any_auto THEN 'Order Delivered!' ELSE 'Order Placed' END,
    CASE
      WHEN v_all_auto AND v_any_auto THEN 'Order #' || LEFT(v_order_id::TEXT, 8) || ' has been automatically delivered. Check Received Orders.'
      ELSE 'Order #' || LEFT(v_order_id::TEXT, 8) || ' is pending admin approval.'
    END
  );

  RETURN v_order_id;
END;
$$;

REVOKE ALL ON FUNCTION public.place_wallet_order(jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.place_wallet_order(jsonb, text) TO authenticated;

-- 5. Pay-per-Success Virtual Number Hold / Capture / Release RPCs (service_role / admin)
CREATE OR REPLACE FUNCTION public.hold_wallet_for_number(
  p_user_id UUID,
  p_service_id UUID,
  p_idempotency_key TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_existing UUID;
  v_service RECORD;
  v_total NUMERIC(12, 2);
  v_balance NUMERIC(12, 2);
  v_vn_order_id UUID;
BEGIN
  SELECT id INTO v_existing FROM public.virtual_number_orders WHERE idempotency_key = p_idempotency_key;
  IF FOUND THEN
    RETURN v_existing;
  END IF;

  SELECT * INTO v_service
  FROM public.virtual_number_services
  WHERE id = p_service_id AND is_active = TRUE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Virtual number service not available';
  END IF;

  v_total := v_service.selling_price + v_service.service_charge;

  UPDATE public.wallets
  SET held_balance = held_balance + v_total,
      updated_at = NOW()
  WHERE user_id = p_user_id
    AND (balance - held_balance) >= v_total
  RETURNING balance INTO v_balance;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Insufficient available wallet balance';
  END IF;

  INSERT INTO public.virtual_number_orders (
    user_id, service_id, provider, country_name, service_name,
    selling_price, service_charge, amount_total, provider_cost, held_amount,
    otp_status, payment_status, idempotency_key,
    expires_at
  )
  VALUES (
    p_user_id, v_service.id, v_service.provider, v_service.country_name, v_service.service_name,
    v_service.selling_price, v_service.service_charge, v_total, v_service.provider_cost, v_total,
    'waiting', 'held', p_idempotency_key,
    NOW() + make_interval(secs => v_service.timeout_seconds)
  )
  RETURNING id INTO v_vn_order_id;

  INSERT INTO public.wallet_transactions (user_id, type, amount, balance_after, reference_id, description)
  VALUES (p_user_id, 'hold', -v_total, v_balance, v_vn_order_id, 'Temporary hold for ' || v_service.country_name || ' ' || v_service.service_name || ' number');

  RETURN v_vn_order_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.capture_number_charge(
  p_vn_order_id UUID,
  p_otp_code TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_order RECORD;
  v_new_balance NUMERIC(12, 2);
BEGIN
  SELECT * INTO v_order
  FROM public.virtual_number_orders
  WHERE id = p_vn_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Virtual number order not found';
  END IF;

  -- Strict idempotency: never double-charge!
  IF v_order.payment_status = 'captured' THEN
    RETURN;
  END IF;

  IF v_order.payment_status <> 'held' THEN
    RAISE EXCEPTION 'Cannot capture charge: order payment status is %', v_order.payment_status;
  END IF;

  UPDATE public.wallets
  SET balance = balance - v_order.held_amount,
      held_balance = GREATEST(0, held_balance - v_order.held_amount),
      updated_at = NOW()
  WHERE user_id = v_order.user_id
  RETURNING balance INTO v_new_balance;

  UPDATE public.virtual_number_orders
  SET otp_code = p_otp_code,
      otp_status = 'received',
      payment_status = 'captured',
      held_amount = 0,
      otp_received_at = NOW()
  WHERE id = p_vn_order_id;

  INSERT INTO public.wallet_transactions (user_id, type, amount, balance_after, reference_id, description)
  VALUES (v_order.user_id, 'hold_capture', -v_order.amount_total, v_new_balance, p_vn_order_id, 'OTP received & charged for ' || COALESCE(v_order.phone_number, v_order.country_name));

  INSERT INTO public.notifications (user_id, title, body)
  VALUES (v_order.user_id, 'OTP Received!', 'Your OTP for ' || COALESCE(v_order.phone_number, v_order.country_name) || ' is: ' || p_otp_code);
END;
$$;

CREATE OR REPLACE FUNCTION public.refund_number_hold(
  p_vn_order_id UUID,
  p_otp_status TEXT DEFAULT 'cancelled',
  p_reason TEXT DEFAULT 'OTP not received — full hold refunded'
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_order RECORD;
  v_balance NUMERIC(12, 2);
BEGIN
  IF p_otp_status NOT IN ('cancelled', 'expired', 'failed') THEN
    RAISE EXCEPTION 'Invalid refund OTP status';
  END IF;

  SELECT * INTO v_order
  FROM public.virtual_number_orders
  WHERE id = p_vn_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Virtual number order not found';
  END IF;

  -- Strict idempotency: never double-refund!
  IF v_order.payment_status = 'refunded' THEN
    RETURN;
  END IF;

  IF v_order.payment_status <> 'held' THEN
    RAISE EXCEPTION 'Cannot refund: order already captured';
  END IF;

  UPDATE public.wallets
  SET held_balance = GREATEST(0, held_balance - v_order.held_amount),
      updated_at = NOW()
  WHERE user_id = v_order.user_id
  RETURNING balance INTO v_balance;

  UPDATE public.virtual_number_orders
  SET otp_status = p_otp_status,
      payment_status = 'refunded',
      held_amount = 0,
      refund_reason = p_reason,
      cancelled_at = NOW()
  WHERE id = p_vn_order_id;

  INSERT INTO public.wallet_transactions (user_id, type, amount, balance_after, reference_id, description)
  VALUES (v_order.user_id, 'hold_release', v_order.amount_total, v_balance, p_vn_order_id, p_reason);

  INSERT INTO public.notifications (user_id, title, body)
  VALUES (v_order.user_id, 'Virtual Number Refunded', v_order.amount_total || ' BDT hold has been released back to your wallet. Reason: ' || p_reason);
END;
$$;

REVOKE ALL ON FUNCTION public.hold_wallet_for_number(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.capture_number_charge(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.refund_number_hold(uuid, text, text) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.hold_wallet_for_number(uuid, uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.capture_number_charge(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.refund_number_hold(uuid, text, text) TO service_role;
