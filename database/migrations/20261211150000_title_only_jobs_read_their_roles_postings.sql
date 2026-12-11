-- Tailoring a job posted with only a title reads what the company most likely
-- asks, from the postings of the same role that carry a description (#74,
-- 2026-12-11; `app/services/inferred_description.py`).
--
-- 1. `role_head(title)` — the role part of a title. Kotak packs role,
--    department and city into one string ("Credit Manager - Tractor and Crop
--    Finance_Tractors and Farm Equipments (TFE)-Credit_Thane"); the role is the
--    piece before the first '_', and before its first '-' when that piece
--    still names two title words.
-- 2. `described_postings_like(job_id, limit)` — live postings with a
--    description whose titles carry most of that role's words, weighted by
--    rarity the way `live_pile` weighs them (at least 70% of the weight), at
--    the same company or in the same country; one per distinct description;
--    the company's own first, then the closest titles. On 300 title-only jobs:
--    259 found at least one (222 at the same company), Kotak 94 of 101.
-- 3. `job_inferred_descriptions` — the text written once per job, shared by
--    everyone who tailors for it. Service role only.
-- 4. When the company's own description lands (the trigger from
--    20261211120000), the written text and the requirement and brief caches
--    built on it are deleted, so the next open reads the real one.
--
-- Not touched: the 8 requirement and brief caches on jobs that now carry no
-- description. They were built when those jobs still had one, or from text a
-- person pasted, and hold real requirements.
--
-- Reverse: drop the table and both functions; restore the trigger function
-- from 20261211120000.

begin;

create or replace function public.role_head(p_title text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select case
    when cardinality(public.title_words(split_part(split_part(coalesce(p_title, ''), '_', 1), '-', 1))) >= 2
      then split_part(split_part(coalesce(p_title, ''), '_', 1), '-', 1)
    else split_part(coalesce(p_title, ''), '_', 1)
  end
$$;

grant execute on function public.role_head(text) to authenticated, service_role;

create or replace function public.described_postings_like(p_job_id text, p_limit integer default 4)
returns table(job_id text, same_company boolean)
language plpgsql
stable
security definer
set search_path = ''
set plan_cache_mode = force_custom_plan
as $$
declare
  v_company text;
  v_country text;
  v_place text[];
  v_head text[];
  v_live numeric;
  v_words text[];
  v_shares numeric[];
  v_total numeric;
begin
  select s.company_name, s.country, s.place_words, public.title_words(public.role_head(j.job_title))
    into v_company, v_country, v_place, v_head
    from public.job_search_index s
    join public.jobs j on j.job_id = s.job_id
   where s.job_id = p_job_id;

  v_head := array(select w from unnest(coalesce(v_head, array[]::text[])) as w where w <> all(coalesce(v_place, array[]::text[])));
  if cardinality(v_head) = 0 then
    return;
  end if;

  select greatest(count(*), 1)::numeric into v_live from public.job_search_index s where s.live;

  select array_agg(t.w order by t.w), array_agg(t.n::numeric / v_live order by t.w)
    into v_words, v_shares
    from (
      select w, count(*) as n
        from public.job_search_index s, unnest(s.title_words) as w
       where s.live and s.title_words && v_head and w = any(v_head)
       group by w
    ) t;
  if v_words is null then
    return;
  end if;
  v_total := (select sum(-ln(u.share)) from unnest(v_words, v_shares) as u(w, share));

  return query
  with cand as (
    select s.job_id as id,
           s.company_name = v_company as same_company,
           cardinality(s.title_words) as title_size,
           s.last_verified_live_at,
           ((select sum(-ln(u.share)) from unnest(v_words, v_shares) as u(w, share)
              where s.title_words @> array[u.w]) / v_total)::numeric as coverage
      from public.job_search_index s
     where s.live and s.has_jd
       and s.job_id <> p_job_id
       and s.title_words && v_words
       and (s.company_name = v_company or s.country = v_country)
  ), top as (
    select *
      from cand
     where cand.coverage >= 0.7
     order by cand.same_company desc, cand.coverage desc, cand.title_size, cand.last_verified_live_at desc nulls last
     limit 40
  ), one as (
    select distinct on (md5(j.job_description))
           top.id, top.same_company, top.coverage, top.title_size, top.last_verified_live_at
      from top
      join public.jobs j on j.job_id = top.id
     order by md5(j.job_description), top.same_company desc, top.coverage desc, top.title_size
  )
  select one.id, one.same_company
    from one
   order by one.same_company desc, one.coverage desc, one.title_size, one.last_verified_live_at desc nulls last
   limit greatest(1, least(coalesce(p_limit, 4), 10));
end;
$$;

revoke all on function public.described_postings_like(text, integer) from public, anon, authenticated;
grant execute on function public.described_postings_like(text, integer) to service_role;

create table if not exists public.job_inferred_descriptions (
  job_id text primary key references public.jobs(job_id) on delete cascade,
  description text not null,
  source_job_ids text[] not null default array[]::text[],
  same_company integer not null default 0,
  created_at timestamptz not null default now()
);

alter table public.job_inferred_descriptions enable row level security;
revoke all on table public.job_inferred_descriptions from anon, authenticated;
grant all on table public.job_inferred_descriptions to service_role;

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
  delete from public.job_inferred_descriptions where job_id = new.job_id;
  delete from public.job_deepenings
   where job_id = new.job_id
     and prompt_key in ('jd_coverage', 'jd_brief');
  return null;
end;
$$;

commit;

notify pgrst, 'reload schema';
