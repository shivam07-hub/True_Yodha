-- The four coin-moving functions are SECURITY DEFINER and take any p_user_id and
-- p_amount, with no check of who is calling. Postgres grants EXECUTE to PUBLIC
-- by default, so anyone holding the public anon key could call
-- /rest/v1/rpc/reward_coins and mint coins for any account, or charge_coins to
-- drain one. Only the backend's service-role client calls them (xp_service,
-- user_provisioning), so they become service-role only.
--
-- increment_xp_and_grant_welcome has had no caller since the welcome grant
-- moved to the user_profiles trigger (DECISIONS XP-DB1); it is locked the same
-- way and left in place (dropping it is a separate, destructive call).
--
-- Rollback: GRANT EXECUTE ON FUNCTION ... TO anon, authenticated.

REVOKE EXECUTE ON FUNCTION public.reward_coins(uuid, integer, text, text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.charge_coins(uuid, integer, text, integer, text, text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.refund_coins(uuid, integer, text, text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.increment_xp_and_grant_welcome(uuid, integer) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.reward_coins(uuid, integer, text, text, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.charge_coins(uuid, integer, text, integer, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.refund_coins(uuid, integer, text, text, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.increment_xp_and_grant_welcome(uuid, integer) TO service_role;
