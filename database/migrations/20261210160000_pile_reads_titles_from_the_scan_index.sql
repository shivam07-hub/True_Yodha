-- The pile reads a job's title, the way career-ops does (#74, 2026-12-10).
--
-- career-ops (santifer/career-ops, modes/scan.md) finds a person's jobs in
-- three steps: read every listing's title and link, keep the titles that carry
-- the person's own words, then judge only those. Myro's pile skipped the middle
-- step. It reached a job only through `role_family`, which is computed from
-- skill tags, which are read from the description. So:
--
--   * a job whose description is the scraper's 133-character placeholder ("No
--     JD provided on the company page…") and whose title names no taxonomy
--     skill had no family and was in no pile: 9,375 live jobs on 2026-12-10;
--   * a job filed under another family was never read, whatever its title.
--
-- The title was taken out on 2026-09-09 for a real reason: the code matched the
-- FAMILY NAME against titles, and "Artificial Intelligence and Machine Learning
-- (AI/ML)" matched 0 of the 2,152 titles in it. A family name is not a search
-- query. The person's words are.
--
-- Replayed on 2026-12-10 against the stored verdicts of the 24 real people with
-- a direction who were active in the last 7 days or follow a company (1,534
-- verdicts, 292 good): a job whose title carries a rare word from the person's
-- role or saved jobs cleared the bar 40.5% of the time, the rest 16.6%. As a
-- FILTER the same words kept only 61% of the good jobs, short of the 90% bar
-- (ADR-0027), so the words ORDER the pile and widen it. They do not shut
-- anything out: family jobs still enter, after the title matches.
--
-- Where the title is read: once per job, when the hourly scan index is rebuilt,
-- never on the read. Measured the same day on Micro: a title regex over `jobs`
-- took 2.6 s cold for 2,150 rows and timed out with the family OR; today's
-- `live_jobs_for_families` took 2.8 s cold for two large families. The same
-- pile read from this index took 134 ms cold.
--
-- This migration:
--   1. `title_words(text)` — the one rule that turns a title into words.
--      Lower-case, split on anything that is not a letter, + or #, keep words
--      of 3+ letters, drop eight joiners, and cut a word longer than 7 letters
--      to its first 6 so "manager" and "management", "analyst" and "analysis"
--      meet. The replay used this rule.
--   2. `job_search_index` gains what the pile filters on: live, has a real
--      description (300+ characters, `job_link_reader.MIN_LISTING_JD_CHARS`),
--      title words, place words, family, company, country, mode, years,
--      seniority, last verified. Its first three columns are unchanged, so
--      `search_live_jobs` and `search_jobs_global` read it as before. It is
--      rebuilt by the same hourly refresh (`refresh_job_search_index`); the
--      pile re-checks liveness against `jobs` through a live partial index, so
--      a listing closed since the rebuild is never judged.
--   3. `live_pile(...)` — the pile page. Jobs in the families OR carrying one
--      of the person's rarer words (at most 5% of live titles), real
--      description only, country and level as `live_jobs_for_families`,
--      ordered by the summed rarity of the person's words each title carries,
--      then most recently verified. A word more live listings carry in their
--      place than in their title ("Jabalpur" in a saved Kotak title) is not
--      one of the person's words.
--
-- A job carrying only the placeholder is left out of every pile here, family
-- or not: 1,389 judgments had been spent reading it (119 people, 413 in the
-- last 30 days, average 2.20), each stored for good. It enters the moment its
-- description lands, at the next hourly rebuild. The fix for the missing
-- descriptions is the scraper's Workday and Oracle detail read (it already
-- reads one for 3,133 of Accenture's 9,664 live jobs).
--
-- Corrected 2026-12-11: both of the last two sentences were wrong. Leaving
-- these jobs out hid them instead of judging them; the full rubric had marked
-- them down for the missing text (5.9% cleared 3.5 against 15.3%), not for the
-- fit, while people saved them 2.4x as often. And the scraper's detail read
-- cannot fix most of them: Kotak's Oracle records carry no description at all.
-- 20261211120000 puts them back in the pile, the judge reads them on their
-- title (`llm_ranker.TITLE_ONLY_JD`), and the verdicts made on the placeholder
-- are re-read on each person's next visit.
--
-- `live_jobs_for_families` stays until the code that calls it is deployed,
-- then a later migration drops it.
--
-- Reverse: drop `live_pile` and `title_words`, recreate `job_search_index`
-- from 20260924 (job_id, search_blob, first_seen and its three indexes).

begin;

create or replace function public.title_words(p_text text)
returns text[]
language sql
immutable
parallel safe
set search_path = ''
as $$
  select coalesce(
           array_agg(distinct case when length(w) > 7 then left(w, 6) else w end),
           array[]::text[]
         )
    from regexp_split_to_table(lower(coalesce(p_text, '')), '[^a-z+#]+') as w
   where length(w) >= 3
     and w <> all (array['and', 'the', 'for', 'with', 'from', 'into', 'other', 'all'])
$$;

revoke all on function public.title_words(text) from public, anon;
grant execute on function public.title_words(text) to authenticated, service_role;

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
       j.last_verified_live_at
  from public.jobs j;

create unique index job_search_index_job_id on public.job_search_index (job_id);
create index job_search_index_blob_trgm on public.job_search_index using gin (search_blob public.gin_trgm_ops);
create index job_search_index_first_seen on public.job_search_index (first_seen desc nulls last);
create index job_search_index_live_title_words on public.job_search_index using gin (title_words) where live;
create index job_search_index_live_place_words on public.job_search_index using gin (place_words) where live;
create index job_search_index_pile_family on public.job_search_index (role_family, last_verified_live_at desc) where live and has_jd;

grant all on public.job_search_index to anon, authenticated, service_role;

create or replace function public.live_pile(
    p_families text[] default null,
    p_titles text[] default null,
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
-- Planned with this call's inputs. A generic plan of the same body took 3.2 s
-- where the planned-with-values one took 148 ms (2026-12-10).
set plan_cache_mode = force_custom_plan
as $$
declare
  v_live numeric;
  v_said text[];
  v_words text[];
  v_shares numeric[];
  v_recall text[];
begin
  select greatest(count(*), 1)::numeric
    into v_live
    from public.job_search_index s
   where s.live and s.has_jd;

  -- The person's words, each with the share of live titles that carry it. A
  -- place is a word more live listings carry in their place than in their
  -- title: "mumbai" 6,438 to 2,285, "jabalp" 55 to 24. City fields also hold
  -- "Sales" and "Project" (10 and 11 rows), so mere presence is not enough.
  v_said := array(
    select distinct w
      from unnest(coalesce(p_titles, array[]::text[])) as t,
           unnest(public.title_words(t)) as w
  );

  -- One grouped scan per field, not three index counts per word (128 ms
  -- against 400 ms, 2026-12-10).
  select coalesce(array_agg(t.w order by t.w), array[]::text[]),
         coalesce(array_agg(t.jd_n::numeric / v_live order by t.w), array[]::numeric[])
    into v_words, v_shares
    from (
      select w, count(*) filter (where s.has_jd) as jd_n, count(*) as title_n
        from public.job_search_index s, unnest(s.title_words) as w
       where s.live and s.title_words && v_said and w = any(v_said)
       group by w
    ) t
    left join (
      select w, count(*) as place_n
        from public.job_search_index s, unnest(s.place_words) as w
       where s.live and s.place_words && v_said and w = any(v_said)
       group by w
    ) p using (w)
   where t.jd_n > 0
     and coalesce(p.place_n, 0) <= t.title_n;

  -- Rare words widen the pile; every word orders it.
  select coalesce(array_agg(u.w), array[]::text[])
    into v_recall
    from unnest(v_words, v_shares) as u(w, share)
   where u.share <= 0.05;

  return query
  with cand as (
    select s.job_id as id,
           s.company_name,
           s.last_verified_live_at,
           coalesce((
             select sum(-ln(u.share))
               from unnest(v_words, v_shares) as u(w, share)
              where s.title_words @> array[u.w]
           ), 0)::numeric as weight
      from public.job_search_index s
     where s.live
       and s.has_jd
       and (
         s.role_family = any(coalesce(p_families, array[]::text[]))
         or s.title_words && v_recall
       )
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
  ), capped as (
    select cand.id,
           cand.weight,
           cand.last_verified_live_at,
           row_number() over (
             partition by coalesce(cand.company_name, '')
             order by cand.weight desc, cand.last_verified_live_at desc nulls last
           ) as rn
      from cand
  ), page as materialized (
    select capped.id,
           row_number() over (
             order by capped.weight desc, capped.last_verified_live_at desc nulls last
           ) as ord
      from capped
     where p_per_company is null or capped.rn <= p_per_company
     order by ord
     limit greatest(1, least(coalesce(p_limit, 400), 1000))
  )
  -- The index is up to an hour old; a listing that closed since leaves the
  -- page here, on at most 1,000 probes of a live partial index. Probed over
  -- the whole candidate set, the planner hashed all 65k live ids (1.9 s).
  select page.id
    from page
   where exists (
     select 1
       from public.jobs j
      where j.job_id = page.id
        and public.listing_is_live(j)
   )
   order by page.ord;
end;
$$;

revoke all on function public.live_pile(text[], text[], text[], integer, numeric, numeric, text[], integer) from public, anon;
grant execute on function public.live_pile(text[], text[], text[], integer, numeric, numeric, text[], integer) to authenticated, service_role;

commit;

notify pgrst, 'reload schema';
