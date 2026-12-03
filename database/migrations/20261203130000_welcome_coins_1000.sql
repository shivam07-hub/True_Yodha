-- #68 Q3 (Shivam, 2026-12-03): new signups get 1,000 coins (was 3,000).
--
-- The welcome gift is granted by the user_profiles triggers (DECISIONS XP-DB1),
-- and each held its own literal 3000. `welcome_coins()` is now the one number
-- both read. Existing balances are untouched (no clawback): the triggers fire
-- only on a new profile row, so the change applies to signups from today.
--
-- Rollback: make welcome_coins() return 3000.

CREATE OR REPLACE FUNCTION public.welcome_coins()
RETURNS integer
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$ SELECT 1000 $$;

CREATE OR REPLACE FUNCTION public.grant_welcome_xp_on_user_profile_insert()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
    IF NEW.welcome_coins_granted IS NOT TRUE THEN
        NEW.coin_balance          := COALESCE(NEW.coin_balance, 0) + public.welcome_coins();
        NEW.welcome_coins_granted := TRUE;
    END IF;
    RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.log_welcome_xp_to_ledger()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
    IF NEW.welcome_coins_granted IS TRUE AND NEW.coin_balance >= public.welcome_coins() THEN
        INSERT INTO public.coin_ledger (user_id, delta, balance_after, action, reason)
        VALUES (NEW.id, public.welcome_coins(), NEW.coin_balance, 'welcome', 'Signup welcome grant');
    END IF;
    RETURN NEW;
END;
$function$;
