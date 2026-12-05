-- The skill-floor alarm counts the stall, not the backlog.
--
-- The dead-man (`dead_man:skill_floor`, opened by the daily closer and the
-- web heartbeat) asks one question: are jobs waiting for Stage A that it has
-- never tried? It read the answer from `count_jobs_missing_skill_floor()`,
-- which also counts every job Stage A tried and found no skill in, and paid
-- for that backlog on every call: 14,920 rows, 10,562 heap pages, 7.1 s cold
-- on 2026-12-05. The closer's call hit the 8 s statement_timeout (57014), its
-- harvest logged `notice.harvest_skill_floor_failed`, and the belt could
-- neither open nor close.
--
-- `count_jobs_awaiting_stage_a()` reads only the stall set. Its WHERE is the
-- claim's work set (`claim_skill_floor_lease`, less the lease) and the
-- predicate of `idx_jobs_skill_floor_pending`, so the count is index-only and
-- costs what the stall costs: one buffer with Stage A caught up. `job_description`
-- is NOT NULL on `jobs`, so Postgres drops that qual from the plan; it stays
-- here so the two definitions read alike.
--
-- `count_jobs_missing_skill_floor()` keeps its shape for the drain CLI, which
-- reports the backlog: each number now has its own partial index and is read
-- index-only (`idx_jobs_floorless_live`, 20261205130000), and the stall column
-- is the function above, so there is one definition of it.
--
-- Revert: drop function public.count_jobs_awaiting_stage_a(); and re-apply
-- count_jobs_missing_skill_floor from 20261027121000_listing_is_live_callers.sql.

CREATE OR REPLACE FUNCTION public.count_jobs_awaiting_stage_a()
 RETURNS integer
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
    SELECT COUNT(*)::INTEGER
    FROM public.jobs AS job
    WHERE job.has_skill_floor IS FALSE
      AND job.skill_floor_attempted_at IS NULL
      AND job.job_description IS NOT NULL;
$function$
;

revoke execute on function public.count_jobs_awaiting_stage_a() from public;
revoke execute on function public.count_jobs_awaiting_stage_a() from anon, authenticated;
grant execute on function public.count_jobs_awaiting_stage_a() to service_role;

CREATE OR REPLACE FUNCTION public.count_jobs_missing_skill_floor()
 RETURNS TABLE(total integer, recommendable integer, awaiting_stage_a integer)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
    SELECT (
               SELECT COUNT(*)
               FROM public.jobs AS job
               WHERE job.has_skill_floor IS FALSE
           )::INTEGER AS total,
           (
               SELECT COUNT(*)
               FROM public.jobs AS job
               WHERE job.has_skill_floor IS FALSE
                 AND public.listing_is_live(job)
           )::INTEGER AS recommendable,
           public.count_jobs_awaiting_stage_a() AS awaiting_stage_a;
$function$
;
