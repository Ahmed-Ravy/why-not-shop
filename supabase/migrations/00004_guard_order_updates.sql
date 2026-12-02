-- 00004: Protect order money fields and status changes

CREATE OR REPLACE FUNCTION public.guard_order_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  -- Internal functions (like refund_order) run as the table owner: allow them.
  IF current_user NOT IN ('authenticated', 'anon') THEN
    RETURN NEW;
  END IF;

  -- Nobody using the API may change these fields
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.user_id IS DISTINCT FROM OLD.user_id
     OR NEW.total_amount IS DISTINCT FROM OLD.total_amount
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Order id, owner, amount and creation time cannot be changed';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    -- Refund/cancel only through refund_order()
    IF NEW.status IN ('refunded', 'cancelled') THEN
      RAISE EXCEPTION 'Use the refund function to refund or cancel an order';
    END IF;
    -- Finished orders cannot be reopened
    IF OLD.status IN ('received', 'refunded', 'cancelled') THEN
      RAISE EXCEPTION 'This order can no longer change status';
    END IF;
    -- Received is only valid after completed
    IF NEW.status = 'received' AND OLD.status <> 'completed' THEN
      RAISE EXCEPTION 'Only a completed order can be marked as received';
    END IF;
  END IF;

  -- Customers cannot touch delivery data or notes
  IF NOT public.is_staff() THEN
    IF NEW.delivery_data IS DISTINCT FROM OLD.delivery_data
       OR NEW.customer_note IS DISTINCT FROM OLD.customer_note THEN
      RAISE EXCEPTION 'Customers can only mark a completed order as received';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_orders_guard
  BEFORE UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.guard_order_update();