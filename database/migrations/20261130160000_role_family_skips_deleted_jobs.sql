-- A deleted job's role family is not recomputed.
--
-- Deleting a job CASCADEs its `job_skills` rows, and the statement-level
-- DELETE trigger (20261130140000) then recomputed role_family, has_skill_floor
-- and main_skills for every job in the transition table, only for the UPDATE
-- of `jobs` to find no row. Profiled 2026-11-30 in prod, rolled back: deleting
-- 50 closed listings spent 315 ms of 2,128 ms in that trigger, about 6 ms a job.
-- With the held listings now unloaded (20261130150000), each listing also
-- carries its judge verdicts and search vector, and a 150-job retire batch
-- crossed PostgREST's 8 s statement_timeout three times running.
--
-- Now the loop reads only jobs that still exist. A job_skills change on a live
-- job is unchanged: its row exists, so it is recomputed as before.
--
-- Reversible: re-apply the function body from 20261130140000.

SET lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.refresh_job_role_family()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
DECLARE
    affected_job_id TEXT;
    resolved_family TEXT;
    has_floor BOOLEAN;
    resolved_main_skills TEXT[];
BEGIN
    FOR affected_job_id IN
        SELECT DISTINCT c.job_id
          FROM changed_rows c
         WHERE EXISTS (SELECT 1 FROM public.jobs j WHERE j.job_id = c.job_id)
    LOOP
        resolved_family := public.role_family_for_job(affected_job_id);
        has_floor := EXISTS (
            SELECT 1 FROM public.job_skills WHERE job_id = affected_job_id
        );

        SELECT COALESCE(array_agg(named.taxonomy_key ORDER BY named.rank), ARRAY[]::TEXT[])
        INTO resolved_main_skills
        FROM (
            SELECT skill.taxonomy_key,
                   ROW_NUMBER() OVER (
                       ORDER BY job_skill.is_primary DESC,
                                job_skill.required_level DESC,
                                skill.taxonomy_key ASC
                   ) AS rank
            FROM public.job_skills AS job_skill
            JOIN public.skills AS skill ON skill.id = job_skill.skill_id
            WHERE job_skill.job_id = affected_job_id
            -- The subquery repeats the window's ordering rather than leaning on it:
            -- a bare LIMIT over an unordered subquery takes 12 ARBITRARY rows and
            -- only then ranks them, which drops must-haves at random.
            ORDER BY job_skill.is_primary DESC,
                     job_skill.required_level DESC,
                     skill.taxonomy_key ASC
            LIMIT 12
        ) AS named;

        UPDATE public.jobs
        SET role_family = resolved_family,
            has_skill_floor = has_floor,
            main_skills = resolved_main_skills
        WHERE job_id = affected_job_id
          AND (role_family IS DISTINCT FROM resolved_family
               OR has_skill_floor IS DISTINCT FROM has_floor
               OR main_skills IS DISTINCT FROM resolved_main_skills);
    END LOOP;
    RETURN NULL;
END;
$function$;
