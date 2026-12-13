-- Canonical Company Industry Module (2026-12-13, Option A — 14 canonical sectors):
-- `companies.industry` is the single canonical source of truth for an employer's
-- industry (14 India-market sectors that roll up cleanly to the 10 broad
-- `industry_group` buckets). A BEFORE INSERT/UPDATE trigger on `jobs` inherits
-- `companies.industry` whenever a scraped job lands without one, and
-- canonicalizes `jobs.industry` + `jobs.industry_group` before embedding runs.
--
-- Only existing live jobs with NULL/blank/'unknown' industry (616 rows, 0.9%)
-- are reconciled so we never trigger a mass re-embed of the 64k+ already-known
-- listings. Reversible by dropping the trigger and helper functions.

CREATE OR REPLACE FUNCTION public.canonical_industry(p_raw text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path TO ''
AS $$
DECLARE
    v text := lower(btrim(coalesce(p_raw, '')));
BEGIN
    IF v = '' OR v = 'unknown' THEN
        RETURN NULL;
    END IF;

    -- Exact canonical names & aliases first
    IF v IN ('fintech') OR v LIKE '%fintech%' THEN
        RETURN 'Fintech';
    END IF;
    IF v IN ('it services', 'it consulting') OR v LIKE '%it service%' OR v LIKE '%it consulting%' THEN
        RETURN 'IT Services';
    END IF;
    IF v IN ('semiconductors') OR v LIKE '%semiconductor%' THEN
        RETURN 'Semiconductors';
    END IF;
    IF v IN ('automotive', 'automotive technology') OR v LIKE '%automotive%' THEN
        RETURN 'Automotive';
    END IF;
    IF v IN ('bfsi', 'banking', 'financial services', 'banking / financial services')
       OR v LIKE '%bank%' OR v LIKE '%financial%' OR v LIKE '%insurance%'
       OR v LIKE '%wealth%' OR v LIKE '%asset management%' OR v LIKE '%capital market%' THEN
        RETURN 'BFSI';
    END IF;
    IF v IN ('consulting', 'consulting & professional services', 'professional services')
       OR v LIKE '%consulting%' OR v LIKE '%advisory%' OR v LIKE '%professional service%' THEN
        RETURN 'Consulting & Professional Services';
    END IF;
    IF v IN ('healthcare & life sciences', 'healthcare', 'pharmaceutical', 'pharma', 'life sciences', 'consumer health', 'healthcare technology')
       OR v LIKE '%health%' OR v LIKE '%pharma%' OR v LIKE '%biotech%' OR v LIKE '%life science%' THEN
        RETURN 'Healthcare & Life Sciences';
    END IF;
    IF v IN ('energy & resources', 'energy', 'energy & industrial', 'energy technology', 'commodities & trading', 'agri inputs')
       OR v LIKE '%energy%' OR v LIKE '%oil%' OR v LIKE '%renewable%' OR v LIKE '%mining%' THEN
        RETURN 'Energy & Resources';
    END IF;
    IF v IN ('logistics & supply chain', 'shipping & logistics', 'shipping / logistics', 'logistics technology')
       OR v LIKE '%logistics%' OR v LIKE '%supply chain%' OR v LIKE '%shipping%' OR v LIKE '%freight%' THEN
        RETURN 'Logistics & Supply Chain';
    END IF;
    IF v IN ('media & telecom', 'telecommunications', 'telecom', 'media & entertainment', 'media & technology')
       OR v LIKE '%telecom%' OR v LIKE '%media%' OR v LIKE '%entertainment%' OR v LIKE '%advertising%' THEN
        RETURN 'Media & Telecom';
    END IF;
    IF v = 'e-commerce & technology' THEN
        RETURN 'Technology';
    END IF;
    IF v IN ('consumer & retail', 'consumer goods', 'consumer services', 'retail', 'retail technology', 'fmcg', 'e-commerce', 'hospitality technology', 'travel technology', 'real estate')
       OR v LIKE '%consumer%' OR v LIKE '%retail%' OR v LIKE '%fmcg%' OR v LIKE '%e-commerce%' OR v LIKE '%hospitality%' OR v LIKE '%travel%' THEN
        RETURN 'Consumer & Retail';
    END IF;
    IF v IN ('manufacturing & industrial', 'manufacturing', 'industrial', 'engineering', 'engineering & industrial', 'engineering & infrastructure', 'engineering & technology', 'industrial & technology', 'industrial & agriculture', 'industrial distribution', 'aerospace & defense', 'data center infrastructure')
       OR v LIKE '%manufactur%' OR v LIKE '%industrial%' OR v LIKE '%engineering%' OR v LIKE '%aerospace%' OR v LIKE '%defense%' OR v LIKE '%infrastructure%' THEN
        RETURN 'Manufacturing & Industrial';
    END IF;
    IF v IN ('technology', 'technology / saas', 'ai', 'analytics', 'cybersecurity', 'developer tools', 'hr technology', 'customer experience')
       OR v LIKE '%tech%' OR v LIKE '%software%' OR v LIKE '%saas%' OR v LIKE '%cyber%' OR v LIKE '%cloud%' OR v LIKE '%developer%' THEN
        RETURN 'Technology';
    END IF;
    IF v IN ('diversified', 'conglomerates') OR v LIKE '%conglomerate%' THEN
        RETURN 'Diversified';
    END IF;

    RETURN 'Diversified';
END;
$$;

CREATE OR REPLACE FUNCTION public.canonical_industry_group(p_raw text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path TO ''
AS $$
    SELECT CASE public.canonical_industry(p_raw)
        WHEN 'IT Services' THEN 'Technology'
        WHEN 'Semiconductors' THEN 'Technology'
        WHEN 'Fintech' THEN 'BFSI'
        WHEN 'Automotive' THEN 'Manufacturing & Industrial'
        ELSE public.canonical_industry(p_raw)
    END;
$$;

-- 1) Seed `companies.industry` from each company's dominant non-unknown job industry.
WITH dominant AS (
    SELECT DISTINCT ON (j.company_id)
        j.company_id,
        public.canonical_industry(j.industry) AS sector
    FROM public.jobs AS j
    WHERE j.company_id IS NOT NULL
      AND public.canonical_industry(j.industry) IS NOT NULL
    GROUP BY j.company_id, public.canonical_industry(j.industry)
    ORDER BY j.company_id, count(*) DESC
)
UPDATE public.companies AS c
SET industry = d.sector,
    updated_at = now()
FROM dominant AS d
WHERE c.id = d.company_id
  AND (c.industry IS NULL OR lower(btrim(c.industry)) IN ('', 'unknown'));

-- 2) Seed all 37 previously-unknown live employers into `companies.industry`.
WITH known_companies(canonical_key, sector) AS (
    VALUES
        ('brillio', 'IT Services'),
        ('ahead', 'IT Services'),
        ('adaptnxttechnologysolutions', 'IT Services'),
        ('carbynetech', 'IT Services'),
        ('sarvamai', 'Technology'),
        ('linkedin', 'Technology'),
        ('netgear', 'Technology'),
        ('exotel', 'Technology'),
        ('aristanetworks', 'Technology'),
        ('moengage', 'Technology'),
        ('safesecurity', 'Technology'),
        ('truecaller', 'Technology'),
        ('6sense', 'Technology'),
        ('lyric', 'Technology'),
        ('atomicwork', 'Technology'),
        ('pebl', 'Technology'),
        ('meltplan', 'Technology'),
        ('resilinc', 'Technology'),
        ('skyflow', 'Technology'),
        ('auxia', 'Technology'),
        ('intervue', 'Technology'),
        ('leucine', 'Technology'),
        ('greycampusodinschool', 'Technology'),
        ('newtonschool', 'Technology'),
        ('beghouconsulting', 'Consulting & Professional Services'),
        ('zinnov', 'Consulting & Professional Services'),
        ('highradius', 'Fintech'),
        ('coupa', 'Fintech'),
        ('fampay', 'Fintech'),
        ('groww', 'Fintech'),
        ('refyne', 'Fintech'),
        ('redpincurrenciesdirect', 'Fintech'),
        ('lendingkart', 'Fintech'),
        ('worldquant', 'BFSI'),
        ('davinciderivatives', 'BFSI'),
        ('cars24', 'Consumer & Retail'),
        ('nobroker', 'Consumer & Retail')
)
UPDATE public.companies AS c
SET industry = k.sector,
    updated_at = now()
FROM known_companies AS k
WHERE c.canonical_key = k.canonical_key
  AND (c.industry IS NULL OR lower(btrim(c.industry)) IN ('', 'unknown'));

-- 3) Single DB write seam: every job inherits `companies.industry` when unset/unknown
-- and normalizes `industry` + `industry_group` BEFORE `prepare_job_embedding`.
CREATE OR REPLACE FUNCTION private.inherit_company_industry()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $$
DECLARE
    v_sector text;
BEGIN
    v_sector := public.canonical_industry(NEW.industry);
    IF v_sector IS NULL AND NEW.company_id IS NOT NULL THEN
        SELECT public.canonical_industry(c.industry)
        INTO v_sector
        FROM public.companies AS c
        WHERE c.id = NEW.company_id;
    END IF;

    IF v_sector IS NOT NULL THEN
        NEW.industry := v_sector;
        NEW.industry_group := public.canonical_industry_group(v_sector);
    END IF;
    RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER inherit_company_industry
    BEFORE INSERT OR UPDATE OF company_id, industry
    ON public.jobs
    FOR EACH ROW
    EXECUTE FUNCTION private.inherit_company_industry();

-- 4) Reconcile ONLY live jobs currently missing/unknown industry (616 rows, 0.9%)
-- so already-known jobs keep their existing embeddings untouched.
UPDATE public.jobs AS j
SET industry = c.industry,
    industry_group = public.canonical_industry_group(c.industry)
FROM public.companies AS c
WHERE j.company_id = c.id
  AND public.listing_is_live(j)
  AND c.industry IS NOT NULL
  AND (j.industry IS NULL OR lower(btrim(j.industry)) IN ('', 'unknown'));

NOTIFY pgrst, 'reload schema';
