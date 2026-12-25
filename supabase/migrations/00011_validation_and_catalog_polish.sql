-- ============================================================================
-- 00011: Server-side Input Validation, Variant Admin RPCs & Catalog Polish
-- ============================================================================

-- 1. Strict server-side phone & payment validation (NOT VALID keeps existing rows safe)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'profiles_phone_bd_check'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_phone_bd_check
      CHECK (
        phone IS NULL
        OR btrim(phone) = ''
        OR (
          regexp_replace(phone, '[\s\-()]', '', 'g') ~ '^(\+?88)?01[3-9][0-9]{8}$'
          AND right(regexp_replace(phone, '[\s\-()]', '', 'g'), 8) !~ '^(\d)\1{7}$'
        )
      ) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'deposits_sender_number_check'
  ) THEN
    ALTER TABLE public.deposits
      ADD CONSTRAINT deposits_sender_number_check
      CHECK (
        (
          method IN ('bKash', 'Nagad')
          AND regexp_replace(sender_number, '[\s\-()]', '', 'g') ~ '^(\+?88)?01[3-9][0-9]{8}$'
          AND right(regexp_replace(sender_number, '[\s\-()]', '', 'g'), 8) !~ '^(\d)\1{7}$'
        )
        OR (
          method = 'Binance'
          AND (
            btrim(sender_number) ~ '^[0-9]{6,15}$'
            OR btrim(sender_number) ~* '^[^\s@]+@[^\s@]+\.[^\s@]+$'
          )
        )
      ) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'deposits_transaction_ref_format_check'
  ) THEN
    ALTER TABLE public.deposits
      ADD CONSTRAINT deposits_transaction_ref_format_check
      CHECK (
        btrim(transaction_ref) ~ '^[A-Za-z0-9_-]{6,32}$'
        AND btrim(transaction_ref) !~* '^(.)\1+$'
      ) NOT VALID;
  END IF;
END $$;

-- 2. Move legacy seed categories/products behind the 5 primary storefront categories
--    (Does NOT delete any existing user data/products)
UPDATE public.categories
SET sort_order = 100
WHERE slug IN ('subscriptions', 'gaming-top-up', 'software-keys', 'digital-services')
  AND sort_order = 0;

UPDATE public.products
SET sort_order = 100
WHERE slug IN (
  'pro-ai-assistant-1m',
  'streamplus-hd-1m',
  'ui-kit-design-bundle',
  'cloud-web-setup-service'
)
  AND sort_order = 0;

-- 3. Keep products.price synced to the lowest active variant price for display
--    when admin updates variants (e.g. YouTube Premium 1M / 3M / 6M).
CREATE OR REPLACE FUNCTION public.sync_product_min_variant_price()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_pid UUID := COALESCE(NEW.product_id, OLD.product_id);
  v_min NUMERIC(12, 2);
BEGIN
  SELECT MIN(price) INTO v_min
  FROM public.product_variants
  WHERE product_id = v_pid AND is_active = TRUE;

  IF v_min IS NOT NULL THEN
    UPDATE public.products
    SET price = v_min, updated_at = NOW()
    WHERE id = v_pid;
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_product_min_variant_price ON public.product_variants;
CREATE TRIGGER trg_sync_product_min_variant_price
  AFTER INSERT OR UPDATE OR DELETE ON public.product_variants
  FOR EACH ROW EXECUTE FUNCTION public.sync_product_min_variant_price();

-- 4. Enable Realtime on catalog tables so Admin edits reflect live on Home/Products
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.products;
EXCEPTION WHEN duplicate_object THEN NULL; WHEN undefined_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.product_variants;
EXCEPTION WHEN duplicate_object THEN NULL; WHEN undefined_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.categories;
EXCEPTION WHEN duplicate_object THEN NULL; WHEN undefined_object THEN NULL;
END $$;
