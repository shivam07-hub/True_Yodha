-- Canonical Job Classification Seam (2026-12-13):
-- Stage A (`settle_skill_floor_claims`) already stamps deterministic `role_function`
-- from the job title with zero LLM cost. Stamp the canonical `career_band` in the
-- same write so SQL feed filters and Python eligibility always read one truth.
-- Also reconciles existing live jobs already stamped with `role_function`
-- (879 missing `career_band` + 538 mismatched `career_band`).
--
-- Reversible by restoring the previous `settle_skill_floor_claims` body from
-- 20261209121000_skill_floor_queue_owns_the_lifecycle.sql.

CREATE OR REPLACE FUNCTION public.career_band_for_role_function(p_role_function text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path TO ''
AS $$
    SELECT CASE lower(trim(coalesce(p_role_function, '')))
        WHEN 'software engineering' THEN 'engineering_data'
        WHEN 'data & analytics' THEN 'engineering_data'
        WHEN 'it & infrastructure' THEN 'engineering_data'
        WHEN 'manufacturing' THEN 'engineering_data'
        WHEN 'finance' THEN 'business_product_operations'
        WHEN 'strategy & consulting' THEN 'business_product_operations'
        WHEN 'sales & marketing' THEN 'business_product_operations'
        WHEN 'operations' THEN 'business_product_operations'
        WHEN 'product management' THEN 'business_product_operations'
        WHEN 'risk & compliance' THEN 'business_product_operations'
        WHEN 'general management' THEN 'business_product_operations'
        WHEN 'supply chain' THEN 'business_product_operations'
        WHEN 'research & science' THEN 'research_people_public_impact'
        WHEN 'hr & people' THEN 'research_people_public_impact'
        WHEN 'legal & compliance' THEN 'research_people_public_impact'
        WHEN 'policy & social impact' THEN 'research_people_public_impact'
        WHEN 'design & creative' THEN 'design_creative'
        ELSE NULL
    END;
$$;

CREATE OR REPLACE FUNCTION public.settle_skill_floor_claims(
    p_job_ids text[],
    p_role_functions text[] DEFAULT NULL::text[]
)
RETURNS integer
LANGUAGE sql
SET search_path TO ''
AS $$
    WITH pairs AS (
        SELECT
            ids.job_id,
            fns.role_function,
            public.career_band_for_role_function(fns.role_function) AS canonical_band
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
        SET
            role_function = p.role_function,
            career_band = COALESCE(p.canonical_band, j.career_band)
        FROM settled AS s
        JOIN pairs AS p ON p.job_id = s.job_id
        WHERE j.job_id = s.job_id
          AND p.role_function IS NOT NULL
          AND (
              j.role_function IS DISTINCT FROM p.role_function
              OR (p.canonical_band IS NOT NULL AND j.career_band IS DISTINCT FROM p.canonical_band)
          )
    )
    SELECT count(*)::INTEGER FROM settled;
$$;

REVOKE ALL ON FUNCTION public.settle_skill_floor_claims(TEXT[], TEXT[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.settle_skill_floor_claims(TEXT[], TEXT[]) TO service_role;

-- Reconcile existing live jobs already stamped with `role_function` so SQL
-- filters immediately see the 879 unstored jobs and match Python on the 538
-- mismatched jobs.
UPDATE public.jobs AS j
SET career_band = public.career_band_for_role_function(j.role_function)
WHERE public.listing_is_live(j)
  AND j.role_function IS NOT NULL
  AND public.career_band_for_role_function(j.role_function) IS NOT NULL
  AND j.career_band IS DISTINCT FROM public.career_band_for_role_function(j.role_function);

NOTIFY pgrst, 'reload schema';
