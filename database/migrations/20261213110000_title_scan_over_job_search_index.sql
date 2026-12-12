-- Full-corpus title scan over `job_search_index` (#75 T2, 2026-12-13).
--
-- Reads EVERY live title in the person's country and year span through their
-- per-direction career-ops `title_filter` (positive phrases, negative phrases,
-- seniority_boost phrases) with NO pre-filter count cut. Runs in background
-- workers (service_role only), never on a user-facing read path.
--
-- 1. Adds `title_lower` (`regexp_replace(lower(btrim(coalesce(j.job_title, ''))), '\s+', ' ', 'g')`)
--    to `public.job_search_index`, preserving every existing column and index so
--    `search_live_jobs`, `search_jobs_global`, `live_pile`, and
--    `refresh_job_search_index` continue working unchanged, plus a partial GIN
--    trigram index `job_search_index_live_title_lower_trgm` over live rows.
-- 2. Adds `public.title_phrase_regex(text[])` — builds a word-boundary POSIX
--    regex ONLY for short 2-3 char alphanumeric tokens (`\m...\M`) so "AI"
--    never matches "Retail". Longer phrases use `LIKE ANY(...)` against the
--    trigram index + `strpos` for weighted scoring (measured 3,089 ms -> ~370 ms
--    on Micro, 2026-12-13, with index recheck drops 23,166 -> 678).
-- 3. Adds `public.title_scan(...)` — applies the positive/negative gate,
--    country, years, one-copy-per-(company, title_words, place_words), optional
--    followed-company filter/cap, and `listing_is_live(j)` recheck; returns
--    every passing job with its weighted `title_score` (Decision 8: 3+ words =
--    3.5, 2 words = 2.5, 1 word = 1.0), `hit_count`, `boosted`, `has_jd`,
--    `last_verified_live_at`, and `company_name`.
--
-- Reverse:
--   * drop function if exists public.title_scan(text[], text[], text[], text[], numeric, numeric, text[], integer);
--   * drop function if exists public.title_phrase_regex(text[]);
--   * recreate `public.job_search_index` from 20261210160000 + 20261211120000.

begin;

drop materialized view public.job_search_index;

create materialized view public.job_search_index as
select j.job_id,
       (((((((coalesce(j.job_title, '') || ' | ') || coalesce(j.company_name, '')) || ' | ')
         || coalesce(j.location_city, '')) || ' | ') || coalesce(j.location_country::text, '')) || ' | ')
         || coalesce(j.role_domain, '') as search_blob,
       j.first_seen,
       public.listing_is_live(j) as live,
       length(btrim(coalesce(j.job_description, ''))) >= 300 as has_jd,
       public.title_words(j.job_title) as title_words,
       public.title_words(coalesce(j.location_city, '') || ' ' || coalesce(j.location_country::text, '')) as place_words,
       j.role_family,
       j.company_name,
       lower(btrim(coalesce(j.location_country::text, ''))) as country,
       lower(btrim(coalesce(j.location_mode::text, ''))) as mode,
       j.min_years_experience,
       j.max_years_experience,
       lower(btrim(coalesce(j.seniority_level, ''))) as seniority,
       j.last_verified_live_at,
       regexp_replace(lower(btrim(coalesce(j.job_title, ''))), '\s+', ' ', 'g') as title_lower
  from public.jobs j;

create unique index job_search_index_job_id on public.job_search_index (job_id);
create index job_search_index_blob_trgm on public.job_search_index using gin (search_blob public.gin_trgm_ops);
create index job_search_index_first_seen on public.job_search_index (first_seen desc nulls last);
create index job_search_index_live_title_words on public.job_search_index using gin (title_words) where live;
create index job_search_index_live_place_words on public.job_search_index using gin (place_words) where live;
create index job_search_index_pile_family on public.job_search_index (role_family, last_verified_live_at desc) where live;
create index job_search_index_live_title_lower_trgm on public.job_search_index using gin (title_lower public.gin_trgm_ops) where live;

grant all on public.job_search_index to anon, authenticated, service_role;

create or replace function public.title_phrase_regex(p_phrases text[])
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select string_agg('\m' || norm || '\M', '|')
  from (
    select distinct regexp_replace(lower(btrim(coalesce(p, ''))), '\s+', ' ', 'g') as norm
    from unnest(coalesce(p_phrases, array[]::text[])) as p
  ) raw
  where norm ~ '^[a-z0-9]{2,3}$';
$$;

revoke all on function public.title_phrase_regex(text[]) from public, anon, authenticated;
grant execute on function public.title_phrase_regex(text[]) to service_role;

create or replace function public.title_scan(
    p_positive text[],
    p_negative text[] default null,
    p_boost text[] default null,
    p_countries text[] default null,
    p_year_hi numeric default null,
    p_centre numeric default null,
    p_companies text[] default null,
    p_per_company integer default null
)
returns table(
    job_id text,
    company_name text,
    title_score numeric,
    hit_count integer,
    boosted boolean,
    has_jd boolean,
    last_verified_live_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
set plan_cache_mode = force_custom_plan
as $$
declare
  v_pos_likes text[];
  v_pos_short_re text;
  v_neg_likes text[];
  v_neg_short_re text;
  v_boost_likes text[];
  v_boost_short_re text;
  v_pos_phrases text[];
  v_pos_is_short boolean[];
  v_pos_weights numeric[];
begin
  select coalesce(array_agg(norm), array[]::text[]),
         coalesce(array_agg(norm ~ '^[a-z0-9]{2,3}$'), array[]::boolean[]),
         coalesce(array_agg(
           case
             when cardinality(string_to_array(norm, ' ')) >= 3 then 3.5::numeric
             when cardinality(string_to_array(norm, ' ')) = 2 then 2.5::numeric
             else 1.0::numeric
           end
         ), array[]::numeric[])
    into v_pos_phrases, v_pos_is_short, v_pos_weights
    from (
      select distinct regexp_replace(lower(btrim(coalesce(p, ''))), '\s+', ' ', 'g') as norm
        from unnest(coalesce(p_positive, array[]::text[])) as p
    ) raw
   where length(norm) >= 2;

  if cardinality(v_pos_phrases) = 0 then
    return;
  end if;

  select coalesce(array_agg(
           '%' || replace(replace(replace(norm, '\', '\\'), '%', '\%'), '_', '\_') || '%'
         ), array[]::text[])
    into v_pos_likes
    from unnest(v_pos_phrases, v_pos_is_short) as u(norm, is_short)
   where not u.is_short;

  v_pos_short_re := public.title_phrase_regex(p_positive);

  select coalesce(array_agg(
           '%' || replace(replace(replace(norm, '\', '\\'), '%', '\%'), '_', '\_') || '%'
         ), array[]::text[])
    into v_neg_likes
    from (
      select distinct regexp_replace(lower(btrim(coalesce(p, ''))), '\s+', ' ', 'g') as norm
        from unnest(coalesce(p_negative, array[]::text[])) as p
    ) raw
   where length(norm) >= 2
     and not (norm ~ '^[a-z0-9]{2,3}$');

  v_neg_short_re := public.title_phrase_regex(p_negative);

  select coalesce(array_agg(
           '%' || replace(replace(replace(norm, '\', '\\'), '%', '\%'), '_', '\_') || '%'
         ), array[]::text[])
    into v_boost_likes
    from (
      select distinct regexp_replace(lower(btrim(coalesce(p, ''))), '\s+', ' ', 'g') as norm
        from unnest(coalesce(p_boost, array[]::text[])) as p
    ) raw
   where length(norm) >= 2
     and not (norm ~ '^[a-z0-9]{2,3}$');

  v_boost_short_re := public.title_phrase_regex(p_boost);

  return query
  with matched as (
    select s.job_id as id,
           s.company_name,
           s.title_lower,
           s.title_words,
           s.place_words,
           s.has_jd,
           s.last_verified_live_at
      from public.job_search_index s
     where s.live
       and (
         (cardinality(v_pos_likes) > 0 and s.title_lower like any(v_pos_likes))
         or (v_pos_short_re is not null and s.title_lower ~ v_pos_short_re)
       )
       and not (cardinality(v_neg_likes) > 0 and s.title_lower like any(v_neg_likes))
       and not (v_neg_short_re is not null and s.title_lower ~ v_neg_short_re)
       and (cardinality(coalesce(p_companies, array[]::text[])) = 0 or s.company_name = any(p_companies))
       and (
         cardinality(coalesce(p_countries, array[]::text[])) = 0
         or s.country = any(p_countries)
         or (s.country = '' and s.mode in ('remote', 'hybrid'))
       )
       and (
         p_year_hi is null
         or (
           case
             when s.min_years_experience is null and s.max_years_experience is null then
               not (
                 s.seniority = any(array['senior','lead','principal','staff','executive','director'])
                 and coalesce(p_centre, 20) < 5
               )
             else coalesce(s.min_years_experience, 0)::numeric <= p_year_hi
           end
         )
       )
  ), once as (
    -- One role, one company, one place: read once.
    select matched.*,
           row_number() over (
             partition by coalesce(matched.company_name, ''), matched.title_words, matched.place_words
             order by matched.has_jd desc, matched.last_verified_live_at desc nulls last, matched.id
           ) as copy
      from matched
  ), scored as (
    select once.id,
           once.company_name,
           coalesce(sc.total_score, 1.0)::numeric as t_score,
           coalesce(sc.hits, 1)::integer as t_hits,
           (
             (cardinality(v_boost_likes) > 0 and once.title_lower like any(v_boost_likes))
             or (v_boost_short_re is not null and once.title_lower ~ v_boost_short_re)
           ) as is_boosted,
           once.has_jd,
           once.last_verified_live_at
      from once
      cross join lateral (
        select sum(u.w) as total_score, count(*) as hits
          from unnest(v_pos_phrases, v_pos_is_short, v_pos_weights) as u(phrase, is_short, w)
         where (not u.is_short and strpos(once.title_lower, u.phrase) > 0)
            or (u.is_short and once.title_lower ~ ('\m' || u.phrase || '\M'))
      ) sc
     where once.copy = 1
  ), capped as (
    select scored.*,
           row_number() over (
             partition by coalesce(scored.company_name, '')
             order by scored.t_score desc, scored.is_boosted desc, scored.has_jd desc,
                      scored.last_verified_live_at desc nulls last, scored.id
           ) as rn
      from scored
  )
  select capped.id,
         capped.company_name,
         capped.t_score,
         capped.t_hits,
         capped.is_boosted,
         capped.has_jd,
         capped.last_verified_live_at
    from capped
   where (p_per_company is null or capped.rn <= p_per_company)
     and exists (
       select 1
         from public.jobs j
        where j.job_id = capped.id
          and public.listing_is_live(j)
     )
   order by capped.t_score desc, capped.is_boosted desc, capped.has_jd desc,
            capped.last_verified_live_at desc nulls last, capped.id;
end;
$$;

revoke all on function public.title_scan(text[], text[], text[], text[], numeric, numeric, text[], integer) from public, anon, authenticated;
grant execute on function public.title_scan(text[], text[], text[], text[], numeric, numeric, text[], integer) to service_role;

commit;

notify pgrst, 'reload schema';
