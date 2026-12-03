-- The followed-company pile is capped per company (#72 M0).
--
-- 20261203120000 let the pile be read for followed companies. Measured right
-- after: three followed names (Accenture, Zinnov, ZS Associates) in two families
-- (Business Consulting, Business Strategy), India, returned 493 live jobs. Read
-- first and even on a full list, that is one company flooding the list and
-- hundreds of judgments for one person.
--
-- So `p_per_company` caps how many jobs any one company contributes, counted
-- across families in the order they are passed, newest first inside each
-- family: 10 per followed company go to the front
-- and are read even when the list is full; the rest stay in the ordinary pile at
-- their place by freshness. A follower has at most 10 companies
-- (`xp_policy.FOLLOWED_COMPANY_LIMIT`), so the block is at most 100 jobs, about
-- 30 for the median follower (140 follows across 45 real people).
--
-- `p_per_company` defaults to null, and null means no cap: every caller that
-- passes neither new argument reads exactly as on 2026-11-27.
--
-- The argument list changes again, so the 6-argument signature is dropped in
-- the same transaction. Nothing calls it yet (applied 30 minutes earlier).
-- Reverse: restore 20261127120000's body and grants.

begin;

drop function if exists public.live_jobs_for_families(text[], text[], integer, numeric, numeric, text[]);

create or replace function public.live_jobs_for_families(
    p_families text[],
    p_countries text[] default null,
    p_limit integer default 400,
    p_year_hi numeric default null,
    p_centre numeric default null,
    p_companies text[] default null,
    p_per_company integer default null
)
returns table(job_id text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  fam text;
  rec record;
  v_limit integer := greatest(1, least(coalesce(p_limit, 400), 1000));
  v_countries text[] := coalesce(p_countries, array[]::text[]);
  v_companies text[] := coalesce(p_companies, array[]::text[]);
  per_company jsonb := '{}'::jsonb;
  taken integer;
  picked jsonb := '[]'::jsonb;
  found integer;
  country text;
  mode text;
begin
  if p_families is null or cardinality(p_families) = 0 then
    return;
  end if;

  foreach fam in array p_families loop
    found := 0;
    for rec in
      select j.job_id, j.last_verified_live_at, j.location_country, j.location_mode, j.company_name
        from public.jobs j
       where public.listing_is_live(j)
         and j.role_family = fam
         and (cardinality(v_companies) = 0 or j.company_name = any(v_companies))
         and (
           p_year_hi is null
           or (
             case
               when j.min_years_experience is null and j.max_years_experience is null then
                 not (
                   lower(btrim(coalesce(j.seniority_level, ''))) = any(
                     array['senior','lead','principal','staff','executive','director']
                   )
                   and coalesce(p_centre, 20) < 5
                 )
               else coalesce(j.min_years_experience, 0)::numeric <= p_year_hi
             end
           )
         )
       order by j.last_verified_live_at desc
    loop
      country := lower(btrim(coalesce(rec.location_country, '')));
      mode := lower(btrim(coalesce(rec.location_mode, '')));
      if cardinality(v_countries) = 0
         or country = any(v_countries)
         or (country = '' and mode in ('remote', 'hybrid'))
      then
        if p_per_company is not null then
          taken := coalesce((per_company->>coalesce(rec.company_name, ''))::integer, 0);
          continue when taken >= p_per_company;
          per_company := jsonb_set(per_company, array[coalesce(rec.company_name, '')], to_jsonb(taken + 1));
        end if;
        picked := picked || jsonb_build_array(jsonb_build_object(
          'id', rec.job_id,
          'at', rec.last_verified_live_at
        ));
        found := found + 1;
        exit when found >= v_limit;
      end if;
    end loop;
  end loop;

  return query
  select item->>'id'
    from jsonb_array_elements(picked) item
   order by item->>'at' desc nulls last
   limit v_limit;
end;
$$;

revoke all on function public.live_jobs_for_families(text[], text[], integer, numeric, numeric, text[], integer) from public, anon;
grant execute on function public.live_jobs_for_families(text[], text[], integer, numeric, numeric, text[], integer) to authenticated, service_role;

commit;

notify pgrst, 'reload schema';
