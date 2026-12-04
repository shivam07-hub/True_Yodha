-- increment_xp_and_grant_welcome granted the welcome gift from app code. The
-- user_profiles trigger has granted it since 2026-05-23 (DECISIONS XP-DB1), the
-- one Python caller (xp_service.grant_welcome_xp) had no caller and was deleted
-- 2026-12-03, and the function was locked to service_role the same day. Nothing
-- calls it. Dropped on Shivam's word, 2026-12-04.
--
-- Rollback: recreate it from 20260523b_xp_ledger_and_atomic_rpcs.sql.

DROP FUNCTION IF EXISTS public.increment_xp_and_grant_welcome(uuid, integer);
