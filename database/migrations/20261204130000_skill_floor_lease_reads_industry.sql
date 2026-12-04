-- #60: Stage A gates a job's skills by its industry and role, so the lease
-- that hands it a job must hand it the job's industry too. Additive: one more
-- column out; the work set, the lease and the ordering are unchanged, and a
-- caller that reads three columns keeps working.
--
-- A changed RETURNS TABLE needs a drop; both statements run in one transaction.

DROP FUNCTION IF EXISTS public.claim_skill_floor_lease(INTEGER, TEXT);

CREATE OR REPLACE FUNCTION public.claim_skill_floor_lease(p_limit INTEGER DEFAULT 100, p_owner TEXT DEFAULT NULL)
RETURNS TABLE(job_id TEXT, job_title TEXT, job_description TEXT, industry TEXT)
LANGUAGE sql
SET search_path = ''
AS $function$
    WITH candidates AS MATERIALIZED (
        SELECT j.job_id
        FROM public.jobs AS j
        WHERE j.has_skill_floor IS FALSE
          AND j.skill_floor_attempted_at IS NULL
          AND j.job_description IS NOT NULL
          AND (
              j.skill_floor_claimed_at IS NULL
              OR j.skill_floor_claimed_at < now() - interval '15 minutes'
              OR j.skill_floor_claimed_by = p_owner
          )
        ORDER BY j.job_id
        FOR UPDATE SKIP LOCKED
        LIMIT greatest(1, least(p_limit, 500))
    ), claimed AS (
        UPDATE public.jobs AS j
        SET skill_floor_claimed_at = now(),
            skill_floor_claimed_by = p_owner
        FROM candidates AS c
        WHERE j.job_id = c.job_id
        RETURNING j.job_id, j.job_title, j.job_description, j.industry
    )
    SELECT c.job_id, c.job_title, c.job_description, c.industry FROM claimed AS c;
$function$;

REVOKE ALL ON FUNCTION public.claim_skill_floor_lease(INTEGER, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_skill_floor_lease(INTEGER, TEXT) TO service_role;
