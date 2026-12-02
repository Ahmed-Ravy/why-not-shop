-- 00005: Close remaining input-tampering gaps

-- 1) Deposits: customers cannot pre-fill review fields
DROP POLICY "Users can create pending deposit" ON public.deposits;
CREATE POLICY "Users can create pending deposit" ON public.deposits
  FOR INSERT WITH CHECK (
    auth.uid() = user_id
    AND status = 'pending'
    AND reviewed_by IS NULL
    AND reviewed_at IS NULL
    AND admin_note IS NULL
  );

ALTER TABLE public.deposits ADD CONSTRAINT deposits_proof_url_safe
  CHECK (proof_url IS NULL OR proof_url !~* '^\s*(javascript|data|vbscript):');

-- 2) Duplicate transaction reference, ignoring case and spaces
CREATE UNIQUE INDEX deposits_transaction_ref_normalized_key
  ON public.deposits (lower(btrim(transaction_ref)));

-- 3) Support tickets: no fake admin replies at creation
DROP POLICY "Users can create support tickets" ON public.support_tickets;
CREATE POLICY "Users can create support tickets" ON public.support_tickets
  FOR INSERT WITH CHECK (
    auth.uid() = user_id
    AND status = 'open'
    AND admin_reply IS NULL
  );

-- 4) Column-level limits for customer updates
REVOKE UPDATE ON public.profiles FROM authenticated;
GRANT UPDATE (full_name, phone, avatar_url, updated_at) ON public.profiles TO authenticated;

REVOKE UPDATE ON public.notifications FROM authenticated;
GRANT UPDATE (is_read) ON public.notifications TO authenticated;

-- 5) Indexes on foreign keys and common filters
CREATE INDEX IF NOT EXISTS idx_products_category_id ON public.products (category_id);
CREATE INDEX IF NOT EXISTS idx_wallet_transactions_user_id ON public.wallet_transactions (user_id);
CREATE INDEX IF NOT EXISTS idx_deposits_user_id ON public.deposits (user_id);
CREATE INDEX IF NOT EXISTS idx_deposits_status ON public.deposits (status);
CREATE INDEX IF NOT EXISTS idx_orders_user_id ON public.orders (user_id);
CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON public.order_items (order_id);
CREATE INDEX IF NOT EXISTS idx_support_tickets_user_id ON public.support_tickets (user_id);
CREATE INDEX IF NOT EXISTS idx_notifications_user_id ON public.notifications (user_id);