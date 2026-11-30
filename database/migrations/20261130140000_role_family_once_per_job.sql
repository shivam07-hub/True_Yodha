-- A floor write recomputed every job twelve times.
--
-- trg_refresh_job_role_family was FOR EACH ROW. AFTER row triggers queue and
-- fire once the statement is done, so each of a job's ~12 rows recomputed the
-- same finished answer — role_family_for_job, the floor check and the top-12
-- mirror — after the first call had already written it. And role_family_for_job
-- re-ran non_family_clusters() (the soft-skill clusters, read out of 35k skills)
-- for every joined row, so one call cost 3.1 ms where one read of the list
-- costs 0.3 ms.
--
-- Measured 2026-11-30 in prod, rolled back: re-writing 40 jobs' floors (480
-- rows) took 2,926 ms, ~6 ms a row. Stage A writes 1,000-row chunks, so one
-- chunk needed ~6 s on a quiet database and crossed PostgREST's 8 s
-- statement_timeout under load: 57014 on three of four attempts at 04:10 on
-- 2026-11-30, and the batch behind the 183 jobs stranded on 2026-11-29.
--
-- Now one statement-level trigger per event reads its transition table and
-- recomputes each DISTINCT job once. The per-job body is the 20260807b body
-- unchanged, so role_family, has_skill_floor and main_skills mean exactly what
-- they did. Postgres allows a transition table only on a single-event trigger,
-- hence three. UPDATE reads the NEW rows only, as the row trigger read
-- NEW.job_id. A cascade from a deleted job fires the DELETE trigger once per
-- parent job instead of once per skill row, so the unload saves the same way.
--
-- Reversible: re-create the FOR EACH ROW trigger and its function body from
-- 20260807b, and role_family_for_job from 20260806h.

SET lock_timeout = '5s';

-- One read of the exclusion list per call. As an argument of `<> ALL` inside
-- the query, the STABLE function was evaluated again for every joined row.
CREATE OR REPLACE FUNCTION public.role_family_for_job(p_job_id TEXT)
RETURNS TEXT
LANGUAGE plpgsql
STABLE
SET search_path TO 'public'
AS $function$
DECLARE
    excluded_clusters CONSTANT TEXT[] := public.non_family_clusters();
    resolved_family TEXT;
BEGIN
    SELECT skill.l2_cluster
    INTO resolved_family
    FROM public.job_skills AS job_skill
    JOIN public.skills AS skill ON skill.id = job_skill.skill_id
    WHERE job_skill.job_id = p_job_id
      AND NULLIF(BTRIM(skill.l2_cluster), '') IS NOT NULL
      AND skill.l2_cluster <> ALL (excluded_clusters)
    GROUP BY skill.l2_cluster
    ORDER BY COUNT(*) DESC, skill.l2_cluster ASC
    LIMIT 1;

    RETURN resolved_family;
END;
$function$;

-- `changed_rows` is each trigger's transition table: the rows the statement
-- inserted, updated (their NEW image) or deleted.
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
    FOR affected_job_id IN SELECT DISTINCT job_id FROM changed_rows LOOP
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

DROP TRIGGER IF EXISTS trg_refresh_job_role_family ON public.job_skills;

CREATE TRIGGER trg_refresh_job_role_family_insert
AFTER INSERT ON public.job_skills
REFERENCING NEW TABLE AS changed_rows
FOR EACH STATEMENT EXECUTE FUNCTION public.refresh_job_role_family();

CREATE TRIGGER trg_refresh_job_role_family_update
AFTER UPDATE ON public.job_skills
REFERENCING NEW TABLE AS changed_rows
FOR EACH STATEMENT EXECUTE FUNCTION public.refresh_job_role_family();

CREATE TRIGGER trg_refresh_job_role_family_delete
AFTER DELETE ON public.job_skills
REFERENCING OLD TABLE AS changed_rows
FOR EACH STATEMENT EXECUTE FUNCTION public.refresh_job_role_family();
