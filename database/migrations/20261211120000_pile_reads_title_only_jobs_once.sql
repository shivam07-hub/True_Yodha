-- The pile takes back the jobs that carry only a title, reads each role once,
-- and the verdicts made on placeholder text are read again (#74, 2026-12-11).
--
-- 1. Title-only jobs back in the pile. Yesterday's `live_pile` left out every
--    job whose description is under 300 characters (15,075 of 64,990 live on
--    2026-12-11: Workday 9,195 from the scraper's per-run read budget, Oracle
--    5,427, Kotak's records carry no description at all). That hid them
--    instead of judging them. Since `f1761804` the judge reads such a job on
--    its title (`llm_ranker.TITLE_ONLY_JD`), so they enter like any job: the
--    person's words order them, and at equal weight a job with a description
--    goes first.
--
-- 2. One role, one company, one place, read once. 30,968 of the 64,990 live
--    jobs repeat another live job's company, title words and place words
--    (6,902 roles; one Accenture role is posted 1,611 times). Each copy cost a
--    judgment and took a place in the pile. The copy with a description is the
--    one read, then the most recently verified.
--
-- 3. A direction with role titles and no family is read by its words. With
--    families, only a rare word (at most 5% of live titles) widens the pile;
--    with none, every one of the person's words does, ordered by rarity.
--
-- 4. The 1,464 verdicts written by the full rubric on a job that carries only
--    the placeholder (111 people, 88 of them on a list today) are no longer
--    current: `~title-only` is appended to their `eval_context_hash`, so
--    Verdict Currency reads them as stale. A stale card stays on the list
--    marked re-reading and is re-read first, the rest when the pile reaches
--    them, and only while the person is on Myro (the drain is presence-gated):
--    nothing is judged for anyone who is away. Rows written after the judge
--    learned titles (`f1761804`, live on the worker by 06:51 UTC) are left
--    alone.
--
-- 5. When a description lands on a job that had none, every verdict on that
--    job was read without it, so the same mark (`~text-landed`) makes them
--    stale and the drain re-reads them with the text. A row trigger on the
--    scraper's update of `job_description`; it fires only on that crossing.
--
-- Measured on Micro, warm, min of 3, 1,000-job pages: 95-232 ms against
-- 40-136 ms for yesterday's function (the dedup window over the candidates).
--
-- Reverse:
--   * drop trigger reread_verdicts_when_text_lands on public.jobs;
--     drop function private.reread_verdicts_when_text_lands();
--   * update public.user_job_matches
--        set eval_context_hash = left(eval_context_hash, length(eval_context_hash) - 11)
--      where eval_context_hash like '%~title-only';
--     (and `- 12` for '%~text-landed');
--   * recreate `live_pile` and `job_search_index_pile_family` from
--     20261210160000.

begin;

-- 4. Verdicts read on placeholder text.
update public.user_job_matches m
   set eval_context_hash = m.eval_context_hash || '~title-only'
  from public.jobs j
 where j.job_id = m.job_id
   and length(btrim(coalesce(j.job_description, ''))) < 300
   and m.eval_context_hash is not null
   and m.eval_context_hash not like '%~%'
   and m.computed_at < '2026-12-11 06:55:00+00';

-- 5. A description lands.
create or replace function private.reread_verdicts_when_text_lands()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.user_job_matches m
     set eval_context_hash = m.eval_context_hash || '~text-landed'
   where m.job_id = new.job_id
     and m.eval_context_hash is not null
     and m.eval_context_hash not like '%~text-landed';
  return null;
end;
$$;

revoke all on function private.reread_verdicts_when_text_lands() from public;

drop trigger if exists reread_verdicts_when_text_lands on public.jobs;
create trigger reread_verdicts_when_text_lands
  after update of job_description on public.jobs
  for each row
  when (
    length(btrim(coalesce(old.job_description, ''))) < 300
    and length(btrim(coalesce(new.job_description, ''))) >= 300
  )
  execute function private.reread_verdicts_when_text_lands();

-- 1-3. The pile.
drop index if exists public.job_search_index_pile_family;
create index job_search_index_pile_family
  on public.job_search_index (role_family, last_verified_live_at desc)
  where live;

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
   where s.live;

  v_said := array(
    select distinct w
      from unnest(coalesce(p_titles, array[]::text[])) as t,
           unnest(public.title_words(t)) as w
  );

  select coalesce(array_agg(t.w order by t.w), array[]::text[]),
         coalesce(array_agg(t.title_n::numeric / v_live order by t.w), array[]::numeric[])
    into v_words, v_shares
    from (
      select w, count(*) as title_n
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
   where coalesce(p.place_n, 0) <= t.title_n;

  -- With families, only a rare word widens the pile; without them the
  -- person's words are the whole way in.
  select coalesce(array_agg(u.w), array[]::text[])
    into v_recall
    from unnest(v_words, v_shares) as u(w, share)
   where u.share <= 0.05
      or cardinality(coalesce(p_families, array[]::text[])) = 0;

  return query
  with cand as (
    select s.job_id as id,
           s.company_name,
           s.title_words,
           s.place_words,
           s.has_jd,
           s.last_verified_live_at,
           coalesce((
             select sum(-ln(u.share))
               from unnest(v_words, v_shares) as u(w, share)
              where s.title_words @> array[u.w]
           ), 0)::numeric as weight
      from public.job_search_index s
     where s.live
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
  ), once as (
    -- One role, one company, one place: read once.
    select cand.*,
           row_number() over (
             partition by coalesce(cand.company_name, ''), cand.title_words, cand.place_words
             order by cand.has_jd desc, cand.last_verified_live_at desc nulls last, cand.id
           ) as copy
      from cand
  ), capped as (
    select once.id,
           once.weight,
           once.has_jd,
           once.last_verified_live_at,
           row_number() over (
             partition by coalesce(once.company_name, '')
             order by once.weight desc, once.has_jd desc, once.last_verified_live_at desc nulls last
           ) as rn
      from once
     where once.copy = 1
  ), page as materialized (
    select capped.id,
           row_number() over (
             order by capped.weight desc, capped.has_jd desc, capped.last_verified_live_at desc nulls last
           ) as ord
      from capped
     where p_per_company is null or capped.rn <= p_per_company
     order by ord
     limit greatest(1, least(coalesce(p_limit, 400), 1000))
  )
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
