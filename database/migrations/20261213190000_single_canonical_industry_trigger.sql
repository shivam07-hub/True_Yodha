-- Unify industry onto ONE canonical 14-sector truth in Postgres:
-- `inherit_company_industry` writes the exact same canonical sector to both
-- `jobs.industry` and `jobs.industry_group`, eliminating the redundant
-- 10-vs-14 dual taxonomy while keeping legacy `industry_group` readers intact.

CREATE OR REPLACE FUNCTION public.canonical_industry_group(p_raw text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path TO ''
AS $$
    SELECT public.canonical_industry(p_raw);
$$;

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
        NEW.industry_group := v_sector;
    END IF;
    RETURN NEW;
END;
$$;

NOTIFY pgrst, 'reload schema';
