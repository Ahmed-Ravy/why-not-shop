-- ============================================================================
-- WHY NOT SHOP - Storage Buckets, Storage RLS Policies & Initial Seed Data
-- ============================================================================

-- 1. CREATE STORAGE BUCKETS
-- product-images: Publicly viewable so storefront can render product photos
-- payment-proofs: Private bucket so only deposit owner & admin can access proofs
INSERT INTO storage.buckets (id, name, public)
VALUES
  ('product-images', 'product-images', TRUE),
  ('payment-proofs', 'payment-proofs', FALSE)
ON CONFLICT (id) DO NOTHING;

-- 2. STORAGE RLS POLICIES FOR product-images
CREATE POLICY "Public can view product images"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'product-images');

CREATE POLICY "Only admin can upload product images"
  ON storage.objects FOR INSERT
  WITH CHECK (bucket_id = 'product-images' AND public.is_admin());

CREATE POLICY "Only admin can update product images"
  ON storage.objects FOR UPDATE
  USING (bucket_id = 'product-images' AND public.is_admin());

CREATE POLICY "Only admin can delete product images"
  ON storage.objects FOR DELETE
  USING (bucket_id = 'product-images' AND public.is_admin());

-- 3. STORAGE RLS POLICIES FOR payment-proofs
-- Users upload inside a folder named with their auth.uid(), e.g. <user_id>/proof.png
CREATE POLICY "Users can upload own payment proof"
  ON storage.objects FOR INSERT
  WITH CHECK (
    bucket_id = 'payment-proofs'
    AND auth.uid()::TEXT = (storage.foldername(name))[1]
  );

CREATE POLICY "Users can view own proof or admin views all proofs"
  ON storage.objects FOR SELECT
  USING (
    bucket_id = 'payment-proofs'
    AND (
      auth.uid()::TEXT = (storage.foldername(name))[1]
      OR public.is_admin()
    )
  );

-- 4. INITIAL CATEGORIES SEED DATA
INSERT INTO public.categories (name, slug, description, icon, is_active)
VALUES
  ('Subscriptions', 'subscriptions', 'Streaming, AI & productivity digital subscriptions', 'Sparkles', TRUE),
  ('Gaming & Top-Up', 'gaming-top-up', 'Game credits, gift cards & top-up services', 'Gamepad2', TRUE),
  ('Software & Keys', 'software-keys', 'Licensed tools, templates & developer resources', 'KeyRound', TRUE),
  ('Digital Services', 'digital-services', 'Design, setup & online digital assistance', 'Zap', TRUE)
ON CONFLICT (slug) DO NOTHING;

-- 5. INITIAL PRODUCTS SEED DATA (4 Featured Products)
INSERT INTO public.products (
  category_id, title, slug, description, price, purchase_cost, stock, delivery_type, is_featured, is_active
)
SELECT
  c.id,
  p.title,
  p.slug,
  p.description,
  p.price,
  p.purchase_cost,
  p.stock,
  p.delivery_type,
  p.is_featured,
  TRUE
FROM (
  VALUES
    ('subscriptions', 'Pro AI Assistant Plan (1 Month)', 'pro-ai-assistant-1m', 'Full access to premium AI chat, coding & research tools for 30 days.', 450.00, 320.00, 25, 'instant', TRUE),
    ('subscriptions', 'StreamPlus HD Account (1 Month)', 'streamplus-hd-1m', 'Private/shared 4K & HD streaming subscription with instant activation.', 290.00, 190.00, 40, 'instant', TRUE),
    ('software-keys', 'UI Kit & Design Bundle Pro', 'ui-kit-design-bundle', 'Complete dark-mode component library, icons & Figma/web starter assets.', 650.00, 300.00, 50, 'instant', TRUE),
    ('digital-services', 'Cloud & Web Setup Service', 'cloud-web-setup-service', 'Guided deployment, domain & environment configuration for your web project.', 1200.00, 600.00, 15, 'manual', TRUE)
) AS p(cat_slug, title, slug, description, price, purchase_cost, stock, delivery_type, is_featured)
JOIN public.categories c ON c.slug = p.cat_slug
ON CONFLICT (slug) DO NOTHING;