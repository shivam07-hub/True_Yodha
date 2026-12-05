-- A floor write updates `jobs` once per statement, not once per job.
--
-- refresh_job_role_family looped over the distinct jobs in its transition
-- table and issued one UPDATE per job. Now one statement resolves every
-- affected job and updates them all: the same three values from the same
-- expressions, written only when one changed, and a deleted job is still
-- skipped (20261130160000).
--
-- What it buys, measured 2026-12-05 in prod and rolled back: the same 100-job
-- update of role_family / has_skill_floor / main_skills took 1,340-2,371 ms as
-- a loop and 982-1,772 ms as one statement, about a quarter less. It is not
-- the fix for the Stage A write's 57014
-- (`capacity_503:db.statement_timeout:...:write_skill_floors`). Timed step by
-- step inside the trigger, the reads were under 1 ms a job. The rest is the
-- first write to each job's row after the claim: role_family and has_skill_floor
-- are indexed, so the update is never HOT and adds an entry to all 58 indexes on
-- `jobs`. For 100 jobs that dirtied 567 pages, against 120 for the settle write
-- to the same rows right after. A 1,000-row chunk still took 2.8-4.0 s on a
-- quiet database. ARCHITECTURE_READ_PATH.md section 43 has the numbers and
-- what is left.
--
-- Checked before applying: on 2,394 floored jobs ingested since 2026-10-01 the new
-- expressions give exactly the stored role_family, has_skill_floor and
-- main_skills. 165 of 606 older jobs differ in main_skills (order, or a short
-- list written by an older rule). They are brought forward when their skills
-- next change.
--
-- Reversible: re-apply the function body from 20261130160000.

SET lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.refresh_job_role_family()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
BEGIN
    WITH affected AS (
        SELECT DISTINCT c.job_id
          FROM changed_rows c
         WHERE EXISTS (SELECT 1 FROM public.jobs j WHERE j.job_id = c.job_id)
    ), resolved AS (
        SELECT affected.job_id,
               public.role_family_for_job(affected.job_id) AS role_family,
               EXISTS (
                   SELECT 1 FROM public.job_skills WHERE job_id = affected.job_id
               ) AS has_skill_floor,
               (
                   SELECT COALESCE(array_agg(named.taxonomy_key::TEXT ORDER BY named.rank), ARRAY[]::TEXT[])
                   FROM (
                       SELECT skill.taxonomy_key,
                              ROW_NUMBER() OVER (
                                  ORDER BY job_skill.is_primary DESC,
                                           job_skill.required_level DESC,
                                           skill.taxonomy_key ASC
                              ) AS rank
                       FROM public.job_skills AS job_skill
                       JOIN public.skills AS skill ON skill.id = job_skill.skill_id
                       WHERE job_skill.job_id = affected.job_id
                       ORDER BY job_skill.is_primary DESC,
                                job_skill.required_level DESC,
                                skill.taxonomy_key ASC
                       LIMIT 12
                   ) AS named
               ) AS main_skills
        FROM affected
    )
    UPDATE public.jobs AS job
    SET role_family = resolved.role_family,
        has_skill_floor = resolved.has_skill_floor,
        main_skills = resolved.main_skills
    FROM resolved
    WHERE job.job_id = resolved.job_id
      AND (job.role_family IS DISTINCT FROM resolved.role_family
           OR job.has_skill_floor IS DISTINCT FROM resolved.has_skill_floor
           OR job.main_skills IS DISTINCT FROM resolved.main_skills);
    RETURN NULL;
END;
$function$;
