-- 00003 Part 1: Function security hardening

-- 1) Fix mutable search_path on helper functions
ALTER FUNCTION public.is_admin() SET search_path = '';
ALTER FUNCTION public.is_staff() SET search_path = '';

-- 2) Money & order RPCs: only logged-in users may call them
REVOKE ALL ON FUNCTION public.approve_deposit(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.reject_deposit(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.place_wallet_order(jsonb, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.refund_order(uuid, text) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.approve_deposit(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reject_deposit(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.place_wallet_order(jsonb, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.refund_order(uuid, text) TO authenticated;