-- The Skill Floor Queue owns the skill-tagging lifecycle.
--
-- specs/ARCHITECTURE_SKILL_FLOOR_QUEUE.md, slice S1, part 2 of 2. It runs
-- after 20261209120000 has committed, so the enqueue trigger already covers
-- every new job before the copy below reads the old ones.
--
-- 1. Copy each existing job's bookkeeping from its five `jobs` columns. This
--    moves pipeline state from one table to another. Nothing is recomputed and
--    no user's work is started, so it is not a backfill.
-- 2. Point the eight functions behind the seam at the queue. Python calls
--    the same RPCs with the same arguments and gets the same rows back.
--
-- After this, `jobs.skill_floor_claimed_*`, `jobs.skill_floor_attempted_at`
-- and `jobs.skill_judged_at` are no longer written. `jobs.has_skill_floor`
-- still is: it is set in the same UPDATE as role_family, so keeping it costs
-- nothing. Slice S2 drops all five and their four partial indexes. That is
-- destructive, so it is Shivam's call.
--
-- Settle still writes `jobs.role_function`, a job fact the label crosstab
-- reads, but only when the value changes. Settle no longer touches
-- skill_floor_attempted_at, which is indexed, so a re-settle no longer forces
-- a non-HOT `jobs` write.
--
-- Rollback: re-apply each function from its previous migration:
--   claim_skill_floor_lease        20261204130000
--   settle_skill_floor_claims      20261205120000
--   count_jobs_awaiting_stage_a    20261205131000
--   count_jobs_missing_skill_floor 20261205131000
--   refresh_job_role_family        20261205140000
--   claim_jobs_for_skill_judgment  20260807_stage_b_judgment_evidence
--   release_skill_judgment_claim   20260807_stage_b_judgment_evidence
--   count_jobs_awaiting_judgment   20261027121000
-- The `jobs` columns are still there. Leases taken in the meantime expire in
-- 15 minutes, and verdicts taken in the meantime are in the queue table.

SET lock_timeout = '5s';

INSERT INTO public.skill_floor_queue
    (job_id, enqueued_at, claimed_at, claimed_by, attempted_at, floored, judged_at)
SELECT j.job_id, j.ingested_at, j.skill_floor_claimed_at, j.skill_floor_claimed_by,
       j.skill_floor_attempted_at, j.has_skill_floor, j.skill_judged_at
FROM public.jobs AS j
ON CONFLICT (job_id) DO NOTHING;

-- Stage A: lease. One predicate defines the work set; count_jobs_awaiting_stage_a
-- spells the same one. jobs.job_description is NOT NULL, so every queued job has text.
CREATE OR REPLACE FUNCTION public.claim_skill_floor_lease(p_limit INTEGER DEFAULT 100, p_owner TEXT DEFAULT NULL)
RETURNS TABLE(job_id TEXT, job_title TEXT, job_description TEXT, industry TEXT)
LANGUAGE sql
SET search_path = ''
AS $function$
    WITH candidates AS MATERIALIZED (
        SELECT q.job_id
        FROM public.skill_floor_queue AS q
        WHERE q.attempted_at IS NULL AND q.floored IS FALSE
          AND (
              q.claimed_at IS NULL
              OR q.claimed_at < now() - interval '15 minutes'
              OR q.claimed_by = p_owner
          )
        ORDER BY q.job_id
        FOR UPDATE SKIP LOCKED
        LIMIT greatest(1, least(p_limit, 500))
    ), claimed AS (
        UPDATE public.skill_floor_queue AS q
        SET claimed_at = now(),
            claimed_by = p_owner
        FROM candidates AS c
        WHERE q.job_id = c.job_id
        RETURNING q.job_id
    )
    SELECT j.job_id, j.job_title, j.job_description, j.industry
    FROM claimed AS c
    JOIN public.jobs AS j ON j.job_id = c.job_id;
$function$;

REVOKE ALL ON FUNCTION public.claim_skill_floor_lease(INTEGER, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_skill_floor_lease(INTEGER, TEXT) TO service_role;

-- Stage A: verdict, written once the batch's skills have landed, with each
-- job's role function beside it (#60).
CREATE OR REPLACE FUNCTION public.settle_skill_floor_claims(p_job_ids TEXT[], p_role_functions TEXT[] DEFAULT NULL)
RETURNS INTEGER
LANGUAGE sql
SET search_path = ''
AS $function$
    WITH pairs AS (
        SELECT ids.job_id, fns.role_function
        FROM unnest(p_job_ids) WITH ORDINALITY AS ids(job_id, n)
        LEFT JOIN unnest(coalesce(p_role_functions, ARRAY[]::TEXT[])) WITH ORDINALITY AS fns(role_function, n)
            USING (n)
    ), settled AS (
        UPDATE public.skill_floor_queue AS q
        SET attempted_at = now()
        FROM pairs AS p
        WHERE q.job_id = p.job_id
          AND q.attempted_at IS NULL
        RETURNING q.job_id
    ), labelled AS (
        UPDATE public.jobs AS j
        SET role_function = p.role_function
        FROM settled AS s
        JOIN pairs AS p ON p.job_id = s.job_id
        WHERE j.job_id = s.job_id
          AND p.role_function IS NOT NULL
          AND j.role_function IS DISTINCT FROM p.role_function
    )
    SELECT count(*)::INTEGER FROM settled;
$function$;

REVOKE ALL ON FUNCTION public.settle_skill_floor_claims(TEXT[], TEXT[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.settle_skill_floor_claims(TEXT[], TEXT[]) TO service_role;

-- Stage A: the stall, for the dead-man. The claim's work set, and nothing else.
CREATE OR REPLACE FUNCTION public.count_jobs_awaiting_stage_a()
 RETURNS integer
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
    SELECT COUNT(*)::INTEGER
    FROM public.skill_floor_queue AS q
    WHERE q.attempted_at IS NULL AND q.floored IS FALSE;
$function$
;

-- Stage A: the backlog, for the drain CLI's report.
CREATE OR REPLACE FUNCTION public.count_jobs_missing_skill_floor()
 RETURNS TABLE(total integer, recommendable integer, awaiting_stage_a integer)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
    SELECT (
               SELECT COUNT(*)
               FROM public.skill_floor_queue AS q
               WHERE q.floored IS FALSE
           )::INTEGER AS total,
           (
               SELECT COUNT(*)
               FROM public.skill_floor_queue AS q
               JOIN public.jobs AS job ON job.job_id = q.job_id
               WHERE q.floored IS FALSE
                 AND public.listing_is_live(job)
           )::INTEGER AS recommendable,
           public.count_jobs_awaiting_stage_a() AS awaiting_stage_a;
$function$
;

-- The job_skills statement trigger: the job's facts on `jobs` and whether it is
-- floored on the queue, resolved once for every affected job.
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
    ), queued AS (
        UPDATE public.skill_floor_queue AS q
        SET floored = resolved.has_skill_floor
        FROM resolved
        WHERE q.job_id = resolved.job_id
          AND q.floored IS DISTINCT FROM resolved.has_skill_floor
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

-- Stage B: lease. A lease 30 minutes old with no verdict is served again.
CREATE OR REPLACE FUNCTION public.claim_jobs_for_skill_judgment(p_limit INTEGER DEFAULT 25)
RETURNS TABLE(job_id TEXT, job_title TEXT, job_description TEXT)
LANGUAGE sql
SET search_path TO ''
AS $function$
    WITH candidates AS MATERIALIZED (
        SELECT q.job_id
        FROM public.skill_floor_queue AS q
        WHERE q.floored IS TRUE
          AND (
              q.judged_at IS NULL
              OR (q.judged_at < now() - interval '30 minutes'
                  AND NOT EXISTS (
                      SELECT 1 FROM public.job_skills AS done
                      WHERE done.job_id = q.job_id AND done.evidence_source = 'judgment'
                  ))
          )
          AND EXISTS (
              SELECT 1 FROM public.job_skills AS s
              WHERE s.job_id = q.job_id AND s.evidence_source = 'stage_a'
          )
        ORDER BY q.job_id
        FOR UPDATE SKIP LOCKED
        LIMIT greatest(1, least(p_limit, 200))
    ), claimed AS (
        UPDATE public.skill_floor_queue AS q
        SET judged_at = now()
        FROM candidates AS c
        WHERE q.job_id = c.job_id
        RETURNING q.job_id
    )
    SELECT j.job_id, j.job_title, j.job_description
    FROM claimed AS c
    JOIN public.jobs AS j ON j.job_id = c.job_id;
$function$;

-- Stage B: give back a lease the model never answered.
CREATE OR REPLACE FUNCTION public.release_skill_judgment_claim(p_job_ids TEXT[])
RETURNS INTEGER
LANGUAGE sql
SET search_path TO ''
AS $function$
    WITH released AS (
        UPDATE public.skill_floor_queue AS q
        SET judged_at = NULL
        WHERE q.job_id = ANY(COALESCE(p_job_ids, ARRAY[]::TEXT[]))
          AND q.judged_at IS NOT NULL
          AND NOT EXISTS (
              SELECT 1 FROM public.job_skills AS done
              WHERE done.job_id = q.job_id AND done.evidence_source = 'judgment'
          )
        RETURNING 1
    )
    SELECT COUNT(*)::INTEGER FROM released;
$function$;

-- Stage B: the queue, for its CLI. The Stage A job ids are read once, not
-- probed per job, and "live" is a join to the live jobs' ids, so it never
-- visits a jobs row. A per-job EXISTS and a jobs-row join took 23-34 s here.
-- The old body, which read the live columns from the 11 MB jobs judgment index,
-- took 6.6 s. This shape took 1.9 s cold and 0.76 s warm, with the same
-- numbers (50,424 total, 48,161 live, 2026-12-09).
CREATE OR REPLACE FUNCTION public.count_jobs_awaiting_judgment()
 RETURNS TABLE(total integer, recommendable integer)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
    SELECT COUNT(*)::INTEGER,
           COUNT(live.job_id)::INTEGER
    FROM (
        SELECT DISTINCT skill.job_id
        FROM public.job_skills AS skill
        WHERE skill.evidence_source = 'stage_a'
    ) AS stage_a
    JOIN public.skill_floor_queue AS q ON q.job_id = stage_a.job_id
    LEFT JOIN (
        SELECT job.job_id FROM public.jobs AS job WHERE public.listing_is_live(job)
    ) AS live ON live.job_id = stage_a.job_id
    WHERE q.judged_at IS NULL AND q.floored IS TRUE;
$function$
;

NOTIFY pgrst, 'reload schema';
