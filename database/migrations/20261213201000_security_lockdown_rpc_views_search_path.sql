-- A2: Lock down service-only SECURITY DEFINER RPCs, switch active views to
-- security_invoker = true, and pin search_path on mutable functions.
--
-- Note: `public.listing_is_live(jobs)` is deliberately excluded from SET search_path
-- because Postgres cannot inline SQL functions with a SET config clause, and
-- partial index matching across `jobs` depends on it inlining.

-- 1. Revoke anon/authenticated EXECUTE on service-only SECURITY DEFINER RPCs
revoke all on function public.refresh_company_skill_demand() from public, anon, authenticated;
grant execute on function public.refresh_company_skill_demand() to service_role;

revoke all on function public.increment_cv_upload_stall_requeue(uuid) from public, anon, authenticated;
grant execute on function public.increment_cv_upload_stall_requeue(uuid) to service_role;

revoke all on function public.location_rule_violations() from public, anon, authenticated;
grant execute on function public.location_rule_violations() to service_role;

revoke all on function public.count_magic_link_attempts_ip(text, integer) from public, anon, authenticated;
grant execute on function public.count_magic_link_attempts_ip(text, integer) to service_role;

revoke all on function public.count_newsletter_attempts_ip(text, integer) from public, anon, authenticated;
grant execute on function public.count_newsletter_attempts_ip(text, integer) to service_role;

revoke all on function public.rls_auto_enable() from public, anon, authenticated;

revoke all on function public.indexable_companies() from public, anon, authenticated;
grant execute on function public.indexable_companies() to service_role;

revoke all on function public.company_open_roles_page(text, integer, integer) from public, anon, authenticated;
grant execute on function public.company_open_roles_page(text, integer, integer) to service_role;

-- 2. Resolve ERROR security_definer_view on active views (jobs_india is retired in Script B1)
alter view public.listing_close_events set (security_invoker = true);
alter view public.listing_feed_presence set (security_invoker = true);
alter view public.taxonomy_skeleton_v set (security_invoker = true);
alter view public.public_profile_v set (security_invoker = true);

-- 2b. Resolve WARN materialized_view_in_api (both are read only via service_role / RPCs)
revoke select on public.job_search_index from anon, authenticated;
revoke select on public.taxonomy_priority_v from anon, authenticated;

-- 3. Pin search_path on mutable functions (excluding listing_is_live for SQL inlining)
alter function private.preserve_job_first_seen() set search_path = public, pg_temp;
alter function public.close_evidence_is_admissible(jsonb) set search_path = public, pg_temp;
alter function public.company_alias_key(text) set search_path = public, pg_temp;
alter function public.company_key(text) set search_path = public, pg_temp;
alter function public.count_job_demand_for_skills(integer[]) set search_path = public, pg_temp;
alter function public.fn_set_updated_at() set search_path = public, pg_temp;
alter function public.ghost_index_payload() set search_path = public, pg_temp;
alter function public.grant_welcome_xp_on_user_profile_insert() set search_path = public, pg_temp;
alter function public.log_welcome_xp_to_ledger() set search_path = public, pg_temp;
alter function public.match_playbook_chunks(text, text, integer) set search_path = public, pg_temp;
alter function public.match_user_memory(text, uuid, integer) set search_path = public, pg_temp;
alter function public.partner_claim_connect_seat(uuid, text, text, text, timestamptz, text, timestamptz) set search_path = public, pg_temp;
alter function public.sector_panel_payload() set search_path = public, pg_temp;
alter function public.story_identity_fold(uuid, uuid, uuid, text, text, uuid[], uuid[], jsonb, text[], uuid[], jsonb) set search_path = public, pg_temp;
alter function public.story_identity_pairs(uuid, double precision) set search_path = public, pg_temp;
alter function public.story_identity_unfold(uuid, uuid, uuid, uuid[], uuid[], uuid[], jsonb, text[], uuid[]) set search_path = public, pg_temp;
alter function public.story_pointer_drop(uuid, uuid) set search_path = public, pg_temp;
alter function public.story_pointer_promote(uuid, uuid) set search_path = public, pg_temp;

notify pgrst, 'reload schema';
