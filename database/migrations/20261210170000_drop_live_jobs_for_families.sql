-- `live_jobs_for_families` has no reader (#74, 2026-12-10).
--
-- The pile reads `live_pile` since 05223ba9 (migration 20261210160000): the
-- person's words against every live title, families beside them. No function
-- body calls the old one (checked in pg_proc the same day).
--
-- Reverse: recreate it from 20261203121000_family_pile_caps_per_followed_company.sql.

begin;

drop function if exists public.live_jobs_for_families(text[], text[], integer, numeric, numeric, text[], integer);

commit;

notify pgrst, 'reload schema';
