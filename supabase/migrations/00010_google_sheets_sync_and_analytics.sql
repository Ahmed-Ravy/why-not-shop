-- ============================================================================
-- 00010: Google Sheets Sync Config/Logs, Bulk Inventory RPC & Analytics RPC
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.sheet_sync_configs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL UNIQUE REFERENCES public.products(id) ON DELETE CASCADE,
  spreadsheet_id TEXT NOT NULL,
  sheet_tab TEXT NOT NULL DEFAULT 'Sheet1',
  is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  last_synced_at TIMESTAMPTZ,
  last_sync_status TEXT,
  last_sync_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_sheet_sync_configs_updated_at ON public.sheet_sync_configs;
CREATE TRIGGER trg_sheet_sync_configs_updated_at
  BEFORE UPDATE ON public.sheet_sync_configs
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.sheet_sync_configs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Only admin manages sheet configs" ON public.sheet_sync_configs;
CREATE POLICY "Only admin manages sheet configs" ON public.sheet_sync_configs
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE TABLE IF NOT EXISTS public.sheet_sync_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID REFERENCES public.products(id) ON DELETE SET NULL,
  direction TEXT NOT NULL CHECK (direction IN ('pull', 'remove', 'reconcile')),
  status TEXT NOT NULL CHECK (status IN ('success', 'partial', 'failed')),
  added_count INTEGER NOT NULL DEFAULT 0,
  removed_count INTEGER NOT NULL DEFAULT 0,
  skipped_count INTEGER NOT NULL DEFAULT 0,
  error_message TEXT,
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sheet_sync_logs_created_at
  ON public.sheet_sync_logs (created_at DESC);

ALTER TABLE public.sheet_sync_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Only admin views sheet sync logs" ON public.sheet_sync_logs;
CREATE POLICY "Only admin views sheet sync logs" ON public.sheet_sync_logs
  FOR SELECT USING (public.is_admin());

-- Bulk inventory import RPC (manual paste for FB/Gmail/VPN/YT Ready Gmail)
CREATE OR REPLACE FUNCTION public.admin_add_inventory_bulk(
  p_product_id UUID,
  p_variant_id UUID DEFAULT NULL,
  p_lines TEXT[] DEFAULT ARRAY[]::TEXT[],
  p_format TEXT DEFAULT 'text',
  p_source TEXT DEFAULT 'manual'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_line TEXT;
  v_clean TEXT;
  v_parts TEXT[];
  v_payload JSONB;
  v_dedupe TEXT;
  v_added INTEGER := 0;
  v_skipped INTEGER := 0;
  v_actor_email TEXT;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: Only admins can add stock inventory';
  END IF;

  IF p_lines IS NULL OR array_length(p_lines, 1) IS NULL THEN
    RETURN jsonb_build_object('added', 0, 'skipped', 0);
  END IF;

  FOREACH v_line IN ARRAY p_lines LOOP
    v_clean := btrim(COALESCE(v_line, ''));
    IF v_clean = '' THEN
      CONTINUE;
    END IF;

    v_parts := string_to_array(v_clean, '|');
    IF p_format = 'uid_pass_2fa' THEN
      v_payload := jsonb_build_object(
        'uid', btrim(COALESCE(v_parts[1], '')),
        'password', btrim(COALESCE(v_parts[2], '')),
        'two_fa', btrim(COALESCE(v_parts[3], ''))
      );
      v_dedupe := lower(btrim(COALESCE(v_parts[1], v_clean)));
    ELSIF p_format = 'gmail_pass' THEN
      v_payload := jsonb_build_object(
        'gmail', btrim(COALESCE(v_parts[1], '')),
        'password', btrim(COALESCE(v_parts[2], ''))
      );
      v_dedupe := lower(btrim(COALESCE(v_parts[1], v_clean)));
    ELSIF p_format = 'user_pass_token' THEN
      v_payload := jsonb_build_object(
        'username', btrim(COALESCE(v_parts[1], '')),
        'password', btrim(COALESCE(v_parts[2], '')),
        'token', btrim(COALESCE(v_parts[3], ''))
      );
      v_dedupe := lower(btrim(COALESCE(v_parts[1], v_clean)));
    ELSE
      v_payload := jsonb_build_object('raw', v_clean);
      v_dedupe := lower(v_clean);
    END IF;

    BEGIN
      INSERT INTO public.digital_inventory (
        product_id, variant_id, credential_format, payload_json, raw_line,
        dedupe_key, status, source, sheet_sync_status
      )
      VALUES (
        p_product_id, p_variant_id, p_format, v_payload, v_clean,
        v_dedupe, 'available',
        CASE WHEN p_source IN ('manual', 'google_sheets', 'bulk_import') THEN p_source ELSE 'manual' END,
        CASE WHEN p_source = 'google_sheets' THEN 'synced' ELSE 'local' END
      );
      v_added := v_added + 1;
    EXCEPTION WHEN unique_violation THEN
      v_skipped := v_skipped + 1;
    END;
  END LOOP;

  SELECT email INTO v_actor_email FROM public.profiles WHERE id = auth.uid();
  INSERT INTO public.admin_audit_logs (actor_id, actor_email, action, target_type, target_id, details)
  VALUES (
    auth.uid(),
    v_actor_email,
    'inventory_bulk_add',
    'product',
    p_product_id::TEXT,
    jsonb_build_object('added', v_added, 'skipped', v_skipped, 'format', p_format, 'source', p_source)
  );

  RETURN jsonb_build_object('added', v_added, 'skipped', v_skipped);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_add_inventory_bulk(uuid, uuid, text[], text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_add_inventory_bulk(uuid, uuid, text[], text, text) TO authenticated;

-- Admin Dashboard Overview Analytics RPC (Total Orders, Sales, Profit, Users + daily series)
CREATE OR REPLACE FUNCTION public.admin_dashboard_overview(p_days INTEGER DEFAULT 7)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_days INTEGER := GREATEST(1, LEAST(COALESCE(p_days, 7), 90));
  v_start TIMESTAMPTZ := date_trunc('day', NOW() - make_interval(days => v_days - 1));
  v_total_orders BIGINT;
  v_total_sales NUMERIC(12, 2);
  v_total_profit NUMERIC(12, 2);
  v_total_users BIGINT;
  v_pending_deposits BIGINT;
  v_pending_orders BIGINT;
  v_open_tickets BIGINT;
  v_pending_sheet_deletes BIGINT;
  v_series JSONB;
BEGIN
  IF NOT public.is_staff() THEN
    RAISE EXCEPTION 'Unauthorized: Staff access required';
  END IF;

  SELECT
    COUNT(*),
    COALESCE(SUM(CASE WHEN o.status IN ('pending', 'processing', 'completed', 'received') THEN o.total_amount ELSE 0 END), 0)
  INTO v_total_orders, v_total_sales
  FROM public.orders o
  WHERE o.created_at >= v_start;

  SELECT
    COALESCE(SUM(
      CASE
        WHEN o.status IN ('pending', 'processing', 'completed', 'received')
          THEN (oi.unit_price - oi.purchase_cost_snapshot) * oi.quantity
        ELSE 0
      END
    ), 0)
  INTO v_total_profit
  FROM public.order_items oi
  JOIN public.orders o ON o.id = oi.order_id
  WHERE o.created_at >= v_start;

  -- Include captured virtual number sales & margin
  v_total_sales := v_total_sales + COALESCE((
    SELECT SUM(amount_total) FROM public.virtual_number_orders
    WHERE payment_status = 'captured' AND created_at >= v_start
  ), 0);
  v_total_profit := v_total_profit + COALESCE((
    SELECT SUM(amount_total - provider_cost) FROM public.virtual_number_orders
    WHERE payment_status = 'captured' AND created_at >= v_start
  ), 0);

  SELECT COUNT(*) INTO v_total_users FROM public.profiles;
  SELECT COUNT(*) INTO v_pending_deposits FROM public.deposits WHERE status = 'pending';
  SELECT COUNT(*) INTO v_pending_orders FROM public.orders WHERE status IN ('pending', 'processing');
  SELECT COUNT(*) INTO v_open_tickets FROM public.support_tickets WHERE status = 'open';
  SELECT COUNT(*) INTO v_pending_sheet_deletes FROM public.digital_inventory WHERE sheet_sync_status IN ('pending_delete', 'failed');

  SELECT COALESCE(jsonb_agg(row_to_json(d) ORDER BY d.day), '[]'::JSONB) INTO v_series
  FROM (
    SELECT
      gs::DATE AS day,
      to_char(gs, 'DD Mon') AS label,
      COALESCE(SUM(o.total_amount), 0) AS sales,
      COUNT(o.id) AS orders
    FROM generate_series(v_start, date_trunc('day', NOW()), interval '1 day') AS gs
    LEFT JOIN public.orders o
      ON date_trunc('day', o.created_at) = gs
      AND o.status IN ('pending', 'processing', 'completed', 'received')
    GROUP BY gs
  ) d;

  RETURN jsonb_build_object(
    'days', v_days,
    'total_orders', v_total_orders,
    'total_sales', v_total_sales,
    'total_profit', v_total_profit,
    'total_users', v_total_users,
    'pending_deposits', v_pending_deposits,
    'pending_orders', v_pending_orders,
    'open_tickets', v_open_tickets,
    'pending_sheet_deletes', v_pending_sheet_deletes,
    'sales_series', v_series
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_dashboard_overview(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_dashboard_overview(integer) TO authenticated;
