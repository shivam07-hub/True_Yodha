-- #60: one deterministic label of what kind of work a job is, stored once.
--
-- `role_function` is what `role_function.for_title` reads from the job title.
-- Stage A writes it when it settles the job (forward pass: jobs floored from
-- now on; no backfill). With it on the row, the places that disagree about a
-- job can be counted in one query instead of re-reading 66k titles:
--   * the scraper's `career_band` against the band of the role function;
--   * the enrichment model's `role_domain` against the role function;
--   * a job with no industry.
-- The daily Notice closer reads `job_label_crosstab()` and opens a
-- `disagreement:*` Notice while any of them disagree.
--
-- Additive. The settle RPC gains an optional second argument, so a worker still
-- running the old code (one argument) keeps working through the deploy. A
-- changed signature needs a drop; both statements run in one transaction.

ALTER TABLE public.jobs ADD COLUMN IF NOT EXISTS role_function TEXT;

COMMENT ON COLUMN public.jobs.role_function IS
  'Role function read from job_title by role_function.for_title (Stage A, #60). One reader; compared daily with career_band and role_domain.';

DROP FUNCTION IF EXISTS public.settle_skill_floor_claims(TEXT[]);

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
        UPDATE public.jobs AS j
        SET skill_floor_attempted_at = now(),
            role_function = coalesce(p.role_function, j.role_function)
        FROM pairs AS p
        WHERE j.job_id = p.job_id
          AND j.skill_floor_attempted_at IS NULL
        RETURNING 1
    )
    SELECT count(*)::INTEGER FROM settled;
$function$;

REVOKE ALL ON FUNCTION public.settle_skill_floor_claims(TEXT[], TEXT[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.settle_skill_floor_claims(TEXT[], TEXT[]) TO service_role;

CREATE OR REPLACE FUNCTION public.job_label_crosstab()
RETURNS TABLE(role_function TEXT, career_band TEXT, role_domain TEXT, industry_unknown BOOLEAN, jobs BIGINT)
LANGUAGE sql
STABLE
SET search_path = ''
AS $function$
    SELECT j.role_function,
           j.career_band,
           nullif(j.role_domain, ''),
           coalesce(j.industry, 'unknown') = 'unknown',
           count(*)
    FROM public.jobs AS j
    WHERE public.listing_is_live(j)
    GROUP BY 1, 2, 3, 4;
$function$;

REVOKE ALL ON FUNCTION public.job_label_crosstab() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.job_label_crosstab() TO service_role;
