-- The /market pile can be read for the companies a person follows (#72 M0).
--
-- Shivam, 2026-12-02: jobs at companies a person follows, inside their role
-- families, country and level, go to the front of the pile and are read even
-- when the list is already full. Same judge, same 3.5 bar.
--
-- They cannot be taken from the ordinary pile: `live_jobs_for_families` keeps
-- the 1,000 freshest per call, and one real four-family target had 2,587 live
-- jobs on 2026-12-02, so a followed company's role can sit past the cut. So the
-- same function takes the followed names and filters before the cut. One
-- definition of "live, in your families, your country, your level" — this is
-- that definition with one more condition, not a copy of it.
--
-- Followed names match `jobs.company_name` exactly: 52 of 59 distinct followed
-- names match a job, and case-insensitive matching adds none (2026-12-03).
--
-- `p_companies` defaults to null, and null reads exactly as before: the code on
-- `main` while this ships passes no companies.
--
-- The argument list changes, so the old signature is dropped in the same
-- transaction: two overloads would leave PostgREST unable to choose.
-- Reverse: restore 20261127120000's body and grants.

begin;

drop function if exists public.live_jobs_for_families(text[], text[], integer, numeric, numeric);

create or replace function public.live_jobs_for_families(
    p_families text[],
    p_countries text[] default null,
    p_limit integer default 400,
    p_year_hi numeric default null,
    p_centre numeric default null,
    p_companies text[] default null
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
      select j.job_id, j.last_verified_live_at, j.location_country, j.location_mode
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

revoke all on function public.live_jobs_for_families(text[], text[], integer, numeric, numeric, text[]) from public, anon;
grant execute on function public.live_jobs_for_families(text[], text[], integer, numeric, numeric, text[]) to authenticated, service_role;

commit;

notify pgrst, 'reload schema';
