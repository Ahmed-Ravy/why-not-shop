-- ============================================================================
-- 00006: Catalog Hierarchy, Variants, Digital Inventory Vault & Public Views
-- ============================================================================

-- 1. Extend categories for hierarchy (parent/sub-categories) & logo metadata
ALTER TABLE public.categories
  ADD COLUMN IF NOT EXISTS parent_id UUID REFERENCES public.categories(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS logo_key TEXT,
  ADD COLUMN IF NOT EXISTS subtitle TEXT,
  ADD COLUMN IF NOT EXISTS sort_order INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_categories_parent_id ON public.categories (parent_id);

-- 2. Extend products for auto/manual delivery modes & customer inputs
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS delivery_mode TEXT NOT NULL DEFAULT 'manual',
  ADD COLUMN IF NOT EXISTS credential_format TEXT NOT NULL DEFAULT 'text',
  ADD COLUMN IF NOT EXISTS google_sheet_tab TEXT,
  ADD COLUMN IF NOT EXISTS requires_customer_input BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS customer_input_label TEXT,
  ADD COLUMN IF NOT EXISTS badge_label TEXT,
  ADD COLUMN IF NOT EXISTS sort_order INTEGER NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'products_delivery_mode_check'
  ) THEN
    ALTER TABLE public.products
      ADD CONSTRAINT products_delivery_mode_check
      CHECK (delivery_mode IN ('manual', 'auto_stock', 'auto_sheet', 'virtual_number'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'products_credential_format_check'
  ) THEN
    ALTER TABLE public.products
      ADD CONSTRAINT products_credential_format_check
      CHECK (credential_format IN ('text', 'uid_pass_2fa', 'gmail_pass', 'user_pass_token'));
  END IF;
END $$;

-- 3. Product Variants (e.g. YouTube Premium 1M / 3M / 6M)
CREATE TABLE IF NOT EXISTS public.product_variants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  duration_months INTEGER CHECK (duration_months IS NULL OR duration_months > 0),
  price NUMERIC(12, 2) NOT NULL CHECK (price >= 0),
  purchase_cost NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (purchase_cost >= 0),
  stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (product_id, name)
);

CREATE INDEX IF NOT EXISTS idx_product_variants_product_id ON public.product_variants (product_id);

DROP TRIGGER IF EXISTS trg_product_variants_updated_at ON public.product_variants;
CREATE TRIGGER trg_product_variants_updated_at
  BEFORE UPDATE ON public.product_variants
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.product_variants ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff can view all variants" ON public.product_variants;
CREATE POLICY "Staff can view all variants" ON public.product_variants
  FOR SELECT USING (public.is_staff());

DROP POLICY IF EXISTS "Only admin can manage variants" ON public.product_variants;
CREATE POLICY "Only admin can manage variants" ON public.product_variants
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- 4. Digital Inventory Vault (strictly Admin-only; never public!)
CREATE TABLE IF NOT EXISTS public.digital_inventory (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  variant_id UUID REFERENCES public.product_variants(id) ON DELETE SET NULL,
  credential_format TEXT NOT NULL DEFAULT 'text'
    CHECK (credential_format IN ('text', 'uid_pass_2fa', 'gmail_pass', 'user_pass_token')),
  payload_json JSONB NOT NULL DEFAULT '{}'::JSONB,
  raw_line TEXT NOT NULL,
  dedupe_key TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'available'
    CHECK (status IN ('available', 'reserved', 'sold')),
  source TEXT NOT NULL DEFAULT 'manual'
    CHECK (source IN ('manual', 'google_sheets', 'bulk_import')),
  sheet_row_key TEXT,
  sheet_sync_status TEXT NOT NULL DEFAULT 'local'
    CHECK (sheet_sync_status IN ('local', 'synced', 'pending_delete', 'deleted', 'failed')),
  sheet_sync_error TEXT,
  assigned_order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL,
  assigned_order_item_id UUID REFERENCES public.order_items(id) ON DELETE SET NULL,
  sold_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (product_id, dedupe_key)
);

CREATE INDEX IF NOT EXISTS idx_digital_inventory_lookup
  ON public.digital_inventory (product_id, variant_id, status);
CREATE INDEX IF NOT EXISTS idx_digital_inventory_sheet_pending
  ON public.digital_inventory (sheet_sync_status)
  WHERE sheet_sync_status IN ('pending_delete', 'failed');

DROP TRIGGER IF EXISTS trg_digital_inventory_updated_at ON public.digital_inventory;
CREATE TRIGGER trg_digital_inventory_updated_at
  BEFORE UPDATE ON public.digital_inventory
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.digital_inventory ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Only admin can manage digital inventory" ON public.digital_inventory;
CREATE POLICY "Only admin can manage digital inventory" ON public.digital_inventory
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- 5. Extend orders & order_items for delivered credentials, variants & profit tracking
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS order_type TEXT NOT NULL DEFAULT 'product',
  ADD COLUMN IF NOT EXISTS delivery_mode TEXT NOT NULL DEFAULT 'manual',
  ADD COLUMN IF NOT EXISTS admin_note TEXT,
  ADD COLUMN IF NOT EXISTS approved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'orders_order_type_check'
  ) THEN
    ALTER TABLE public.orders
      ADD CONSTRAINT orders_order_type_check
      CHECK (order_type IN ('product', 'virtual_number'));
  END IF;
END $$;

ALTER TABLE public.order_items
  ADD COLUMN IF NOT EXISTS variant_id UUID REFERENCES public.product_variants(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS variant_name TEXT,
  ADD COLUMN IF NOT EXISTS customer_input TEXT,
  ADD COLUMN IF NOT EXISTS delivered_data TEXT,
  ADD COLUMN IF NOT EXISTS purchase_cost_snapshot NUMERIC(12, 2) NOT NULL DEFAULT 0;

-- 6. Hide purchase_cost from public product API (DB-level security)
-- Restrict raw products table SELECT to staff only; expose public_products view without purchase_cost.
DROP POLICY IF EXISTS "Anyone can view active products" ON public.products;
DROP POLICY IF EXISTS "Staff can view all products" ON public.products;
CREATE POLICY "Staff can view all products" ON public.products
  FOR SELECT USING (public.is_staff());

CREATE OR REPLACE VIEW public.public_products AS
SELECT
  p.id,
  p.category_id,
  p.title,
  p.slug,
  p.description,
  p.price,
  CASE
    WHEN p.delivery_mode IN ('auto_stock', 'auto_sheet') THEN (
      SELECT COUNT(*)::INTEGER
      FROM public.digital_inventory di
      WHERE di.product_id = p.id
        AND di.variant_id IS NULL
        AND di.status = 'available'
    )
    ELSE p.stock
  END AS stock,
  p.image_url,
  p.delivery_type,
  p.delivery_mode,
  p.credential_format,
  p.requires_customer_input,
  p.customer_input_label,
  p.badge_label,
  p.is_featured,
  p.is_active,
  p.sort_order,
  p.created_at,
  p.updated_at,
  (
    SELECT COUNT(*)::INTEGER
    FROM public.product_variants pv
    WHERE pv.product_id = p.id AND pv.is_active = TRUE
  ) AS variant_count
FROM public.products p
WHERE p.is_active = TRUE;

CREATE OR REPLACE VIEW public.public_product_variants AS
SELECT
  pv.id,
  pv.product_id,
  pv.name,
  pv.duration_months,
  pv.price,
  CASE
    WHEN p.delivery_mode IN ('auto_stock', 'auto_sheet') THEN (
      SELECT COUNT(*)::INTEGER
      FROM public.digital_inventory di
      WHERE di.product_id = pv.product_id
        AND di.variant_id = pv.id
        AND di.status = 'available'
    )
    ELSE pv.stock
  END AS stock,
  pv.is_active,
  pv.sort_order
FROM public.product_variants pv
JOIN public.products p ON p.id = pv.product_id
WHERE pv.is_active = TRUE AND p.is_active = TRUE;

GRANT SELECT ON public.public_products TO anon, authenticated;
GRANT SELECT ON public.public_product_variants TO anon, authenticated;

-- 7. Seed the 5 main categories + sub-categories (idempotent)
INSERT INTO public.categories (name, slug, description, icon, logo_key, subtitle, sort_order, is_active)
VALUES
  ('Facebook ID', 'facebook', 'BM Create New, Cookies, Old & 1 Day Old Facebook IDs', 'Facebook', 'facebook', '4+ Variations', 1, TRUE),
  ('Virtual Number', 'virtual-number', 'Live OTP virtual numbers for WhatsApp & apps', 'Phone', 'whatsapp', 'Live OTP', 2, TRUE),
  ('YouTube Premium', 'youtube-premium', 'Ready Gmail or activate on your own Gmail (1M/3M/6M)', 'Youtube', 'youtube', '1M / 3M / 6M', 3, TRUE),
  ('VPN', 'vpn', 'Fast & secure premium VPN accounts', 'Shield', 'vpn', 'Secure & Fast', 4, TRUE),
  ('Gmail', 'gmail', 'Fresh New Gmail & aged Old Gmail accounts', 'Mail', 'gmail', 'New & Old', 5, TRUE)
ON CONFLICT (slug) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  logo_key = EXCLUDED.logo_key,
  subtitle = EXCLUDED.subtitle,
  sort_order = EXCLUDED.sort_order,
  is_active = TRUE;

-- Seed Facebook sub-categories
INSERT INTO public.categories (name, slug, description, parent_id, logo_key, subtitle, sort_order, is_active)
SELECT sub.name, sub.slug, sub.description, p.id, 'facebook', sub.subtitle, sub.sort_order, TRUE
FROM (
  VALUES
    ('BM Create New ID', 'fb-bm-create-new-id', 'Fresh BM ready Facebook IDs delivered via Google Sheets', 'Auto Delivery', 1),
    ('Cookies ID', 'fb-cookies-id', 'Facebook IDs ready for fast access', 'Auto Delivery', 2),
    ('Old ID', 'fb-old-id', 'Aged Facebook IDs with higher trust', 'Auto Delivery', 3),
    ('1 Day Old ID', 'fb-1-day-old-id', '1 day aged Facebook accounts', 'Auto Delivery', 4)
) AS sub(name, slug, description, subtitle, sort_order)
CROSS JOIN (SELECT id FROM public.categories WHERE slug = 'facebook' LIMIT 1) p
ON CONFLICT (slug) DO UPDATE SET
  parent_id = EXCLUDED.parent_id,
  logo_key = EXCLUDED.logo_key,
  subtitle = EXCLUDED.subtitle,
  sort_order = EXCLUDED.sort_order;

-- Seed Gmail sub-categories
INSERT INTO public.categories (name, slug, description, parent_id, logo_key, subtitle, sort_order, is_active)
SELECT sub.name, sub.slug, sub.description, p.id, 'gmail', sub.subtitle, sub.sort_order, TRUE
FROM (
  VALUES
    ('New Gmail', 'gmail-new', 'Fresh Gmail accounts (Gmail | Password)', 'Auto Delivery', 1),
    ('Old Gmail', 'gmail-old', 'Aged Gmail accounts (Gmail | Password)', 'Auto Delivery', 2)
) AS sub(name, slug, description, subtitle, sort_order)
CROSS JOIN (SELECT id FROM public.categories WHERE slug = 'gmail' LIMIT 1) p
ON CONFLICT (slug) DO UPDATE SET
  parent_id = EXCLUDED.parent_id,
  logo_key = EXCLUDED.logo_key,
  subtitle = EXCLUDED.subtitle,
  sort_order = EXCLUDED.sort_order;

-- 8. Seed Core Digital Products (idempotent)
INSERT INTO public.products (
  category_id, title, slug, description, price, purchase_cost, stock,
  delivery_type, delivery_mode, credential_format, google_sheet_tab,
  requires_customer_input, customer_input_label, badge_label, is_featured, sort_order, is_active
)
SELECT
  c.id, p.title, p.slug, p.description, p.price, p.purchase_cost, p.stock,
  p.delivery_type, p.delivery_mode, p.credential_format, p.google_sheet_tab,
  p.requires_customer_input, p.customer_input_label, p.badge_label, p.is_featured, p.sort_order, TRUE
FROM (
  VALUES
    ('fb-bm-create-new-id', 'BM Create New ID', 'fb-bm-create-new-id', 'Facebook BM Create New ID — delivered automatically in UID | Password | 2FA format from synced Google Sheets stock.', 450.00, 300.00, 0, 'instant', 'auto_sheet', 'uid_pass_2fa', 'BM_New', FALSE, NULL, 'Best Seller', TRUE, 1),
    ('fb-cookies-id', 'Cookies ID', 'fb-cookies-id', 'Facebook Cookies ID — delivered automatically in UID | Password | 2FA format.', 350.00, 220.00, 0, 'instant', 'auto_sheet', 'uid_pass_2fa', 'Cookies_ID', FALSE, NULL, NULL, TRUE, 2),
    ('fb-old-id', 'Old ID', 'fb-old-id', 'Aged Facebook Old ID — delivered automatically in UID | Password | 2FA format.', 320.00, 200.00, 0, 'instant', 'auto_sheet', 'uid_pass_2fa', 'Old_ID', FALSE, NULL, 'Popular', TRUE, 3),
    ('fb-1-day-old-id', '1 Day Old ID', 'fb-1-day-old-id', '1 Day Old Facebook ID — delivered automatically in UID | Password | 2FA format.', 280.00, 170.00, 0, 'instant', 'auto_sheet', 'uid_pass_2fa', 'One_Day_Old', FALSE, NULL, NULL, TRUE, 4),
    ('youtube-premium', 'YouTube Premium (Ready Gmail)', 'yt-premium-ready-gmail', 'Pre-activated Gmail with YouTube Premium. Choose 1, 3, or 6 Months. Delivered automatically as Gmail | Password.', 350.00, 220.00, 0, 'instant', 'auto_stock', 'gmail_pass', NULL, FALSE, NULL, 'Auto Delivery', TRUE, 5),
    ('youtube-premium', 'YouTube Premium (Your Gmail)', 'yt-premium-own-gmail', 'Activate YouTube Premium directly on your own Gmail address. Choose 1, 3, or 6 Months. Manual admin approval.', 320.00, 180.00, 999, 'manual', 'manual', 'text', NULL, TRUE, 'Your Gmail Address', 'Manual', TRUE, 6),
    ('vpn', 'Premium VPN Account (1 Month)', 'premium-vpn-1m', 'High-speed VPN account delivered automatically as Username/Gmail | Password | Token.', 250.00, 130.00, 0, 'instant', 'auto_stock', 'user_pass_token', NULL, FALSE, NULL, 'Auto Delivery', TRUE, 7),
    ('gmail-new', 'New Gmail Account', 'new-gmail-account', 'Fresh Gmail account delivered automatically in Gmail | Password format.', 40.00, 20.00, 0, 'instant', 'auto_stock', 'gmail_pass', NULL, FALSE, NULL, NULL, TRUE, 8),
    ('gmail-old', 'Old Gmail Account', 'old-gmail-account', 'Aged Old Gmail account delivered automatically in Gmail | Password format.', 120.00, 70.00, 0, 'instant', 'auto_stock', 'gmail_pass', NULL, FALSE, NULL, 'Popular', TRUE, 9)
) AS p(cat_slug, title, slug, description, price, purchase_cost, stock, delivery_type, delivery_mode, credential_format, google_sheet_tab, requires_customer_input, customer_input_label, badge_label, is_featured, sort_order)
JOIN public.categories c ON c.slug = p.cat_slug
ON CONFLICT (slug) DO NOTHING;

-- Seed YouTube Premium 1M / 3M / 6M variants
INSERT INTO public.product_variants (product_id, name, duration_months, price, purchase_cost, stock, sort_order, is_active)
SELECT p.id, v.name, v.months, v.price, v.cost, v.stock, v.sort_order, TRUE
FROM (
  VALUES
    ('yt-premium-ready-gmail', '1 Month', 1, 350.00, 220.00, 0, 1),
    ('yt-premium-ready-gmail', '3 Months', 3, 950.00, 600.00, 0, 2),
    ('yt-premium-ready-gmail', '6 Months', 6, 1750.00, 1100.00, 0, 3),
    ('yt-premium-own-gmail', '1 Month', 1, 320.00, 180.00, 999, 1),
    ('yt-premium-own-gmail', '3 Months', 3, 880.00, 500.00, 999, 2),
    ('yt-premium-own-gmail', '6 Months', 6, 1600.00, 950.00, 999, 3)
) AS v(slug, name, months, price, cost, stock, sort_order)
JOIN public.products p ON p.slug = v.slug
ON CONFLICT (product_id, name) DO NOTHING;
