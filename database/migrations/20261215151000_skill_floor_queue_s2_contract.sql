-- Skill Floor Queue S2 — contract (`specs/ARCHITECTURE_SKILL_FLOOR_QUEUE.md`, BACKLOG R2 / R14).
--
-- S1 (`20261209120000`, `20261209121000`) moved all Stage A queue bookkeeping onto
-- `public.skill_floor_queue`, and `20261211140000_retire_stage_b.sql` dropped
-- `jobs.skill_judged_at` + `idx_jobs_awaiting_judgment`.
--
-- Post-S1 scrape proof verified 2026-12-15:
--   * 9,101 new scraped jobs enqueued since 2026-12-10 (`run_marker = 20261214`);
--   * 9,101 / 9,101 attempted (100% Stage A drain), 8,643 floored;
--   * 0 queries in post-reset `pg_stat_statements` and 0 views/triggers/Python callers
--     reference `has_skill_floor`, `skill_floor_attempted_at`, `skill_floor_claimed_at`,
--     or `skill_floor_claimed_by` on `public.jobs`.
--
-- This migration:
--   1. Updates `public.refresh_job_role_family()` so it writes `floored` only to
--      `public.skill_floor_queue` and updates only job facts (`role_family`, `main_skills`)
--      on `public.jobs`.
--   2. Drops the 3 remaining queue partial indexes on `public.jobs` (~4.7 MB:
--      `idx_jobs_missing_skill_floor`, `idx_jobs_skill_floor_pending`, `idx_jobs_floorless_live`).
--   3. Drops the 4 retired bookkeeping columns from `public.jobs`.
--
-- Reversible by re-adding the 4 columns on `public.jobs`, backfilling from
-- `public.skill_floor_queue`, and recreating the 3 partial indexes from 20261209121000.

SET lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.refresh_job_role_family()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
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
               ) AS has_floor,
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
    ), queued AS (
        UPDATE public.skill_floor_queue AS q
        SET floored = resolved.has_floor
        FROM resolved
        WHERE q.job_id = resolved.job_id
          AND q.floored IS DISTINCT FROM resolved.has_floor
    )
    UPDATE public.jobs AS job
    SET role_family = resolved.role_family,
        main_skills = resolved.main_skills
    FROM resolved
    WHERE job.job_id = resolved.job_id
      AND (job.role_family IS DISTINCT FROM resolved.role_family
           OR job.main_skills IS DISTINCT FROM resolved.main_skills);
    RETURN NULL;
END;
$function$;

DROP INDEX IF EXISTS public.idx_jobs_missing_skill_floor;
DROP INDEX IF EXISTS public.idx_jobs_skill_floor_pending;
DROP INDEX IF EXISTS public.idx_jobs_floorless_live;

ALTER TABLE public.jobs
    DROP COLUMN IF EXISTS has_skill_floor,
    DROP COLUMN IF EXISTS skill_floor_attempted_at,
    DROP COLUMN IF EXISTS skill_floor_claimed_at,
    DROP COLUMN IF EXISTS skill_floor_claimed_by;

NOTIFY pgrst, 'reload schema';
