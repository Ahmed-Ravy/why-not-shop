-- ============================================================================
-- WHY NOT SHOP - Initial Database Schema, RLS, Triggers & Atomic Functions
-- ============================================================================

-- 1. PROFILES TABLE
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  full_name TEXT,
  phone TEXT,
  avatar_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. USER ROLES TABLE (Role Separation for Security)
CREATE TABLE public.user_roles (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('customer', 'support', 'admin')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. CATEGORIES TABLE
CREATE TABLE public.categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  slug TEXT NOT NULL UNIQUE,
  description TEXT,
  icon TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. PRODUCTS TABLE
CREATE TABLE public.products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id UUID REFERENCES public.categories(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  description TEXT,
  price NUMERIC(12, 2) NOT NULL CHECK (price >= 0),
  purchase_cost NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (purchase_cost >= 0),
  stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
  image_url TEXT,
  delivery_type TEXT NOT NULL DEFAULT 'manual' CHECK (delivery_type IN ('instant', 'manual')),
  is_featured BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. WALLETS TABLE
CREATE TABLE public.wallets (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  balance NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (balance >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. WALLET TRANSACTIONS (Immutable Ledger)
CREATE TABLE public.wallet_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('deposit', 'order_payment', 'refund', 'admin_adjustment')),
  amount NUMERIC(12, 2) NOT NULL,
  balance_after NUMERIC(12, 2) NOT NULL,
  reference_id UUID,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. DEPOSITS TABLE
CREATE TABLE public.deposits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  method TEXT NOT NULL CHECK (method IN ('bKash', 'Nagad', 'Binance')),
  amount NUMERIC(12, 2) NOT NULL CHECK (amount >= 20),
  sender_number TEXT NOT NULL,
  transaction_ref TEXT NOT NULL UNIQUE,
  proof_url TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  admin_note TEXT,
  reviewed_by UUID REFERENCES public.profiles(id),
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. ORDERS TABLE
CREATE TABLE public.orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  total_amount NUMERIC(12, 2) NOT NULL CHECK (total_amount >= 0),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'completed', 'received', 'cancelled', 'refunded')),
  customer_note TEXT,
  delivery_data TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. ORDER ITEMS TABLE
CREATE TABLE public.order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  product_id UUID REFERENCES public.products(id) ON DELETE SET NULL,
  product_title TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_price NUMERIC(12, 2) NOT NULL CHECK (unit_price >= 0)
);

-- 10. SUPPORT TICKETS TABLE
CREATE TABLE public.support_tickets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  subject TEXT NOT NULL,
  message TEXT NOT NULL,
  admin_reply TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'answered', 'closed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 11. NOTIFICATIONS TABLE
CREATE TABLE public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- HELPER FUNCTION: Server-Side Admin & Staff Check
-- ============================================================================
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid() AND role = 'admin'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_staff()
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid() AND role IN ('admin', 'support')
  );
$$;

-- ============================================================================
-- TRIGGERS: Auto-create Profile, Role & Wallet on User Signup + updated_at
-- ============================================================================
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, avatar_url)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name', split_part(NEW.email, '@', 1)),
    NEW.raw_user_meta_data->>'avatar_url'
  );

  INSERT INTO public.user_roles (user_id, role)
  VALUES (NEW.id, 'customer');

  INSERT INTO public.wallets (user_id, balance)
  VALUES (NEW.id, 0.00);

  RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Generic updated_at trigger function
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_profiles_updated_at BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_products_updated_at BEFORE UPDATE ON public.products FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_orders_updated_at BEFORE UPDATE ON public.orders FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_tickets_updated_at BEFORE UPDATE ON public.support_tickets FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- ENABLE ROW LEVEL SECURITY (RLS) ON ALL 11 TABLES
-- ============================================================================
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deposits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- RLS POLICIES (18+ Strict Policies)
-- ============================================================================

-- 1. Profiles
CREATE POLICY "Users can view own profile or admin views all" ON public.profiles
  FOR SELECT USING (auth.uid() = id OR public.is_staff());
CREATE POLICY "Users can update own profile" ON public.profiles
  FOR UPDATE USING (auth.uid() = id);

-- 2. User Roles (Users can read own role; ONLY Admin can modify)
CREATE POLICY "Users can view own role or admin views all" ON public.user_roles
  FOR SELECT USING (auth.uid() = user_id OR public.is_admin());
CREATE POLICY "Only admin can manage roles" ON public.user_roles
  FOR ALL USING (public.is_admin());

-- 3. Categories (Public read active; Admin full access)
CREATE POLICY "Anyone can view active categories" ON public.categories
  FOR SELECT USING (is_active = TRUE OR public.is_admin());
CREATE POLICY "Only admin can manage categories" ON public.categories
  FOR ALL USING (public.is_admin());

-- 4. Products (Public read active; Admin full access)
CREATE POLICY "Anyone can view active products" ON public.products
  FOR SELECT USING (is_active = TRUE OR public.is_admin());
CREATE POLICY "Only admin can manage products" ON public.products
  FOR ALL USING (public.is_admin());

-- 5. Wallets (Read-only for user; NO direct client insert/update!)
CREATE POLICY "Users can view own wallet or admin views all" ON public.wallets
  FOR SELECT USING (auth.uid() = user_id OR public.is_admin());

-- 6. Wallet Transactions (Read-only ledger)
CREATE POLICY "Users can view own transactions or admin views all" ON public.wallet_transactions
  FOR SELECT USING (auth.uid() = user_id OR public.is_admin());

-- 7. Deposits
CREATE POLICY "Users can view own deposits or admin views all" ON public.deposits
  FOR SELECT USING (auth.uid() = user_id OR public.is_admin());
CREATE POLICY "Users can create pending deposit" ON public.deposits
  FOR INSERT WITH CHECK (auth.uid() = user_id AND status = 'pending');

-- 8. Orders
CREATE POLICY "Users can view own orders or staff views all" ON public.orders
  FOR SELECT USING (auth.uid() = user_id OR public.is_staff());
CREATE POLICY "Users can mark completed order as received" ON public.orders
  FOR UPDATE USING (auth.uid() = user_id AND status = 'completed')
  WITH CHECK (auth.uid() = user_id AND status = 'received');
CREATE POLICY "Staff can update orders" ON public.orders
  FOR UPDATE USING (public.is_staff());

-- 9. Order Items
CREATE POLICY "Users can view own order items or staff views all" ON public.order_items
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = order_items.order_id AND (o.user_id = auth.uid() OR public.is_staff())
    )
  );

-- 10. Support Tickets
CREATE POLICY "Users can view own tickets or staff views all" ON public.support_tickets
  FOR SELECT USING (auth.uid() = user_id OR public.is_staff());
CREATE POLICY "Users can create support tickets" ON public.support_tickets
  FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Staff can update support tickets" ON public.support_tickets
  FOR UPDATE USING (public.is_staff());

-- 11. Notifications
CREATE POLICY "Users can view own notifications" ON public.notifications
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can mark own notifications read" ON public.notifications
  FOR UPDATE USING (auth.uid() = user_id);

-- ============================================================================
-- ATOMIC RPC FUNCTIONS (Secure Server-Side Money & Order Operations)
-- ============================================================================

-- A. Approve Deposit (Atomic)
CREATE OR REPLACE FUNCTION public.approve_deposit(p_deposit_id UUID, p_admin_note TEXT DEFAULT NULL)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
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
  IF v_deposit.status <> 'pending' THEN
    RAISE EXCEPTION 'Deposit has already been processed';
  END IF;

  UPDATE public.deposits
  SET status = 'approved',
      admin_note = COALESCE(p_admin_note, admin_note),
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

-- B. Reject Deposit
CREATE OR REPLACE FUNCTION public.reject_deposit(p_deposit_id UUID, p_admin_note TEXT DEFAULT 'Payment could not be verified')
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deposit RECORD;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: Only admins can reject deposits';
  END IF;

  SELECT * INTO v_deposit FROM public.deposits WHERE id = p_deposit_id FOR UPDATE;
  IF NOT FOUND OR v_deposit.status <> 'pending' THEN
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

-- C. Place Order with Wallet (Atomic: Deduct Wallet + Deduct Stock + Create Order)
CREATE OR REPLACE FUNCTION public.place_wallet_order(
  p_items JSONB,
  p_customer_note TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_item JSONB;
  v_product RECORD;
  v_qty INTEGER;
  v_total NUMERIC(12, 2) := 0;
  v_new_balance NUMERIC(12, 2);
  v_order_id UUID;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Cart is empty';
  END IF;

  -- Calculate total & lock product rows
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_qty := (v_item->>'quantity')::INTEGER;
    IF v_qty IS NULL OR v_qty <= 0 THEN
      RAISE EXCEPTION 'Invalid item quantity';
    END IF;

    SELECT * INTO v_product FROM public.products
    WHERE id = (v_item->>'product_id')::UUID AND is_active = TRUE
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Product unavailable';
    END IF;

    IF v_product.stock < v_qty THEN
      RAISE EXCEPTION 'Insufficient stock for %', v_product.title;
    END IF;

    v_total := v_total + (v_product.price * v_qty);
  END LOOP;

  -- Check & deduct wallet balance
  UPDATE public.wallets
  SET balance = balance - v_total,
      updated_at = NOW()
  WHERE user_id = v_user_id AND balance >= v_total
  RETURNING balance INTO v_new_balance;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Insufficient wallet balance';
  END IF;

  -- Create Order
  INSERT INTO public.orders (user_id, total_amount, status, customer_note)
  VALUES (v_user_id, v_total, 'pending', p_customer_note)
  RETURNING id INTO v_order_id;

  -- Deduct stock & insert order items
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_qty := (v_item->>'quantity')::INTEGER;
    SELECT * INTO v_product FROM public.products WHERE id = (v_item->>'product_id')::UUID;

    UPDATE public.products
    SET stock = stock - v_qty
    WHERE id = v_product.id;

    INSERT INTO public.order_items (order_id, product_id, product_title, quantity, unit_price)
    VALUES (v_order_id, v_product.id, v_product.title, v_qty, v_product.price);
  END LOOP;

  -- Record Wallet Ledger
  INSERT INTO public.wallet_transactions (user_id, type, amount, balance_after, reference_id, description)
  VALUES (v_user_id, 'order_payment', -v_total, v_new_balance, v_order_id, 'Payment for Order #' || LEFT(v_order_id::TEXT, 8));

  RETURN v_order_id;
END;
$$;

-- D. Refund Order (Atomic)
CREATE OR REPLACE FUNCTION public.refund_order(p_order_id UUID, p_reason TEXT DEFAULT 'Order refunded by Admin')
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order RECORD;
  v_new_balance NUMERIC(12, 2);
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: Only admins can refund orders';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found';
  END IF;
  IF v_order.status IN ('refunded', 'cancelled') THEN
    RAISE EXCEPTION 'Order already refunded or cancelled';
  END IF;

  UPDATE public.orders
  SET status = 'refunded',
      updated_at = NOW()
  WHERE id = p_order_id;

  UPDATE public.wallets
  SET balance = balance + v_order.total_amount,
      updated_at = NOW()
  WHERE user_id = v_order.user_id
  RETURNING balance INTO v_new_balance;

  INSERT INTO public.wallet_transactions (user_id, type, amount, balance_after, reference_id, description)
  VALUES (v_order.user_id, 'refund', v_order.total_amount, v_new_balance, p_order_id, p_reason);

  INSERT INTO public.notifications (user_id, title, body)
  VALUES (v_order.user_id, 'Order Refunded', v_order.total_amount || ' BDT has been refunded to your wallet for Order #' || LEFT(p_order_id::TEXT, 8));
END;
$$;