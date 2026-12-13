-- A3: Deepen `search_live_jobs` onto `job_search_index.title_lower` / `live` / `mode`
-- and `search_job_companies` onto Tier-0 `company_directory` (271 rows).
-- Also adds `company_dominant_industry(p_company text)` backed by `idx_jobs_lower_company_first_seen`
-- so `job_importer.company_industry` no longer issues `.ilike("company_name", ...)` on `jobs`.
--
-- Unlocks dropping `idx_jobs_job_title_trgm_all` (30.33 MB) and
-- `idx_jobs_company_name_trgm_all` (14.62 MB) in post-deploy cleanup Script B2.

create or replace function public.search_live_jobs(
    p_terms     text[],
    p_cities    text[]  default null,
    p_countries text[]  default null,
    p_mode      text    default null,
    p_match_all boolean default true,
    p_limit     integer default 120
)
returns table(
    job_id           text,
    job_title        text,
    company_name     text,
    location_city    text,
    location_country text,
    location_mode    text,
    role_domain      text,
    first_seen       integer,
    locations        text[]
)
language plpgsql
stable
set search_path = 'public'
as $$
declare
    v_join      text := case when coalesce(p_match_all, true) then ' and ' else ' or ' end;
    v_titles    text;
    v_cities    text;
    v_countries text;
    v_mode      text := nullif(lower(btrim(coalesce(p_mode, ''))), '');
    v_limit     integer := greatest(1, least(coalesce(p_limit, 120), 500));
    v_sql       text;
begin
    -- Filter directly on job_search_index.title_lower (backed by
    -- job_search_index_live_title_lower_trgm), live, and mode before PK-joining jobs.
    select string_agg(format('s.title_lower like %L', '%' || lower(btrim(t)) || '%'), v_join)
      into v_titles
      from unnest(coalesce(p_terms, array[]::text[])) as t
     where t is not null and length(btrim(t)) > 0;

    if v_titles is null then
        return;
    end if;

    select string_agg(format('s.search_blob ilike %L', '%' || c || '%'), ' or ')
      into v_cities
      from unnest(coalesce(p_cities, array[]::text[])) as c
     where c is not null and length(btrim(c)) > 0;

    select string_agg(format('s.search_blob ilike %L', '%' || c || '%'), ' or ')
      into v_countries
      from unnest(coalesce(p_countries, array[]::text[])) as c
     where c is not null and length(btrim(c)) > 0;

    v_sql := format($f$
        select j.job_id, j.job_title, j.company_name, j.location_city,
               j.location_country::text, j.location_mode::text, j.role_domain,
               j.first_seen, j.locations
          from (
                select s.job_id, s.first_seen
                  from public.job_search_index s
                 where s.live
                   and (%s)
                   and (%s)
                   and (%s)
                   and (%L::text is null or s.mode = %L)
                 order by s.first_seen desc nulls last
                 limit %s
               ) hit
          join public.jobs j on j.job_id = hit.job_id
         where public.listing_is_live(j)
           and (%L::text is null or lower(btrim(coalesce(j.location_mode::text, ''))) = %L)
         order by hit.first_seen desc nulls last
         limit %s
    $f$,
        v_titles,
        coalesce(v_cities, 'true'),
        coalesce(v_countries, 'true'),
        v_mode, v_mode,
        v_limit * 2,
        v_mode, v_mode,
        v_limit
    );

    return query execute v_sql;
end;
$$;

create or replace function public.search_job_companies(
    search_term  text,
    result_limit integer default 10
)
returns table(company_name text)
language sql
stable
set search_path = ''
as $$
  with cleaned as (
    select
      lower(btrim(search_term)) as term,
      greatest(1, least(coalesce(result_limit, 10), 20)) as scoped_limit
  ),
  escaped as (
    select
      term,
      replace(replace(replace(term, '\', '\\'), '%', '\%'), '_', '\_') as pattern,
      scoped_limit
    from cleaned
    where term <> ''
  )
  select d.name as company_name
  from public.company_directory d
  cross join escaped e
  where d.sort_key like '%' || e.pattern || '%' escape '\'
  order by
    case
      when d.sort_key = e.term then 0
      when d.sort_key like e.pattern || '%' escape '\' then 1
      else 2
    end,
    d.sort_key,
    d.name
  limit (select scoped_limit from escaped);
$$;

create or replace function public.company_dominant_industry(
    p_company text
)
returns text
language sql
stable
set search_path = ''
as $$
  select industry
  from (
    select j.industry
    from public.jobs j
    where lower(j.company_name) = lower(btrim(p_company))
      and j.industry is not null
      and j.industry <> 'unknown'
    order by j.first_seen desc nulls last
    limit 200
  ) sample
  group by industry
  order by count(*) desc, industry asc
  limit 1;
$$;

revoke all on function public.company_dominant_industry(text) from public, anon, authenticated;
grant execute on function public.company_dominant_industry(text) to service_role;

notify pgrst, 'reload schema';
