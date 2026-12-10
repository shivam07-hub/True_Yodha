-- The role picker finds a family from the title a person types (#74 F2).
--
-- Measured 2026-12-10: typing "program manager" offered one family, Industrial
-- Engineering (5 jobs). The search read each family's ONE sample title
-- (`label`) and its name, and families are named for skills, not titles: 135
-- live program manager roles exist, 35 of them under Project Management, which
-- the search never offered. A real direction ended on a family no job carries
-- (#74 F1). "business analyst" and "product manager" missed their families the
-- same way.
--
-- Reading the titles live costs 4.2s (an ILIKE over 50k live jobs). The daily
-- role-family refresh already reads every live title once, so it keeps them:
--   1. role_family_titles: every cleaned live title, per family, with how many
--      live jobs carry it. Tier 0, rebuilt with the labels.
--   2. refresh_role_family_labels cleans each title once (_rf_titles) and fills
--      both the label and the new table from it. Otherwise the 20261123120000
--      body, unchanged; still one read of public.jobs.
--   3. list_role_families' search also matches a family whose live titles have
--      a word starting with what was typed ("hr" finds HR Executive, not Shri).
--      A family whose name matches still comes first, then the family where
--      most live jobs carry the typed title. Suggestions and restore are as
--      they were.
--
-- Additive and reversible: drop the table and re-create both functions from
-- 20261123120000 and 20260913100000. Grants are kept by create or replace.

create table if not exists public.role_family_titles (
  family       text        not null,
  title        text        not null,
  open_count   integer     not null,
  refreshed_at timestamptz not null,
  primary key (family, title)
);

comment on table public.role_family_titles is
  'Every cleaned live job title per role family, with its live count. Corpus '
  'data, no per-user data. Rebuilt by refresh_role_family_labels(); read by '
  'list_role_families() search (#74 F2).';

alter table public.role_family_titles enable row level security;

drop policy if exists "role family titles are public" on public.role_family_titles;
create policy "role family titles are public"
  on public.role_family_titles for select using (true);

-- The search matches a word start anywhere in the title; trigram serves that.
create index if not exists idx_role_family_titles_title_trgm
  on public.role_family_titles using gin (title public.gin_trgm_ops);

-- ── 1–2. The refresh keeps the titles it already reads ──────────────────────

create or replace function public.refresh_role_family_labels()
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_now      timestamptz := now();
  v_rows     integer;
  v_weights  integer;
  v_profile  integer;
  v_bands    integer;
  v_titles   integer;
begin
  -- Every step below reads this one set; each used to re-read public.jobs.
  drop table if exists pg_temp._rf_live;
  create temp table _rf_live on commit drop as
  select j.job_id,
         j.role_family as family,
         j.job_title,
         coalesce(nullif(public.canonical_source_seniority(j.seniority_level), ''), 'unknown') as seniority,
         j.career_band
  from public.jobs j
  where j.role_family is not null and public.listing_is_live(j);
  analyze pg_temp._rf_live;

  -- Every live title, cleaned once: the label is the commonest, and the role
  -- picker searches them all (public.role_family_titles, #74 F2).
  drop table if exists pg_temp._rf_titles;
  create temp table _rf_titles on commit drop as
  select family, cleaned_title, count(*) as title_count
  from (
    select family,
           btrim(regexp_replace(
             regexp_replace(
               regexp_replace(
                 regexp_replace(job_title, '^[[:space:]]*(RB-LS:|Branch:)[[:space:]]*', '', 'i'),
                 '[[:space:]]+L[1-5][[:space:]]*$', '', 'i'),
               '([[:space:]]*-[[:space:]]*Sales){2,}[[:space:]]*$', '', 'i'),
             '[[:space:]]+', ' ', 'g')) as cleaned_title
    from pg_temp._rf_live where nullif(btrim(job_title), '') is not null
  ) cleaned
  where cleaned_title <> ''
  group by family, cleaned_title;

  with family_counts as (
    select family, count(*)::integer as open_count from pg_temp._rf_live group by family
  ), labels as (
    select family, cleaned_title as label,
           row_number() over (partition by family order by title_count desc, cleaned_title asc) as label_rank
    from pg_temp._rf_titles
  ), fresh as (
    select c.family, l.label, c.open_count
    from family_counts c join labels l on l.family = c.family and l.label_rank = 1
  ), upserted as (
    insert into public.role_family_labels (family, label, open_count, refreshed_at, is_catch_all)
    select f.family, f.label, f.open_count, v_now,
           (f.family like 'General %' or f.family like 'Other %'
            or f.family in ('Business Operations','Business Management','Business Solutions',
                            'Business Leadership','Business Continuity','Computer Science',
                            'Administrative Support and Clerical Tasks',
                            'Office and Productivity Equipment and Technology',
                            'Scripting Languages','Query Languages'))
    from fresh f
    on conflict (family) do update
      set label = excluded.label, open_count = excluded.open_count, refreshed_at = excluded.refreshed_at
    returning family
  )
  select count(*)::integer into v_rows from upserted;

  delete from public.role_family_labels where refreshed_at <> v_now;

  delete from public.role_family_titles;
  insert into public.role_family_titles (family, title, open_count, refreshed_at)
  select t.family, t.cleaned_title, t.title_count::integer, v_now
  from pg_temp._rf_titles t
  where exists (select 1 from public.role_family_labels f where f.family = t.family);
  get diagnostics v_titles = row_count;

  delete from public.role_family_skill_weights;

  with fam_skill as (
    select lj.family, js.skill_id,
           sum(case when js.is_primary then 2 else 1 end)::numeric as demand
    from pg_temp._rf_live lj join public.job_skills js on js.job_id = lj.job_id
    group by lj.family, js.skill_id
  ), family_total as (
    select family, count(*)::numeric as jobs from pg_temp._rf_live group by family
  ), corpus as (select count(distinct family)::numeric as families from fam_skill),
  idf as (
    select fs.skill_id, ln((select families from corpus) / count(*)::numeric) as idf
    from fam_skill fs group by fs.skill_id
  ), inserted as (
    insert into public.role_family_skill_weights (family, skill_id, weight)
    select fs.family, fs.skill_id, ((fs.demand / ft.jobs) * i.idf)::real
    from fam_skill fs join family_total ft on ft.family = fs.family join idf i on i.skill_id = fs.skill_id
    where i.idf > 0
    returning 1
  )
  select count(*)::integer into v_weights from inserted;

  update public.role_family_labels snap
  set weight_norm = coalesce(agg.norm, 0), top_skills = coalesce(agg.names, array[]::text[])
  from (
    select w.family, sqrt(sum(w.weight::numeric * w.weight::numeric))::real as norm,
           (array_agg(sk.display_name order by w.weight desc, sk.display_name asc))[1:8] as names
    from public.role_family_skill_weights w join public.skills sk on sk.id = w.skill_id
    where nullif(btrim(sk.display_name), '') is not null
    group by w.family
  ) agg
  where agg.family = snap.family;

  update public.role_family_labels
  set weight_norm = 0, top_skills = array[]::text[]
  where family not in (select family from public.role_family_skill_weights);

  delete from public.career_band_scope;

  with banded as (
    select family, career_band, count(*)::integer as n
    from pg_temp._rf_live
    where career_band is not null
    group by family, career_band
  ), shares as (
    select family, career_band, n, sum(n) over (partition by family) as tot from banded
  ), keep as (
    select family, array_agg(career_band order by n desc) as bands
    from shares where n::numeric / tot >= 0.25 group by family
  ), set_bands as (
    update public.role_family_labels snap
    set bands = k.bands
    from keep k where k.family = snap.family
    returning 1
  ), clear_bands as (
    update public.role_family_labels
    set bands = array[]::text[]
    where family not in (select family from banded)
    returning 1
  ), band_jobs as (
    select career_band as band, sum(n)::integer as job_count from banded group by career_band
  ), band_families as (
    select b.band, count(*)::integer as family_count
    from keep k cross join lateral unnest(k.bands) as b(band)
    group by b.band
  ), band_rows as (
    insert into public.career_band_scope (band, job_count, family_count, refreshed_at)
    select j.band, j.job_count, coalesce(fam.family_count, 0), v_now
    from band_jobs j left join band_families fam on fam.band = j.band
    returning 1
  )
  select count(*)::integer into v_bands from band_rows;

  delete from public.role_family_profile;
  delete from public.role_family_scope;

  insert into public.role_family_scope (family, seniority, job_count)
  select l.family, l.seniority, count(*)::integer
  from pg_temp._rf_live l
  where exists (select 1 from public.role_family_labels f where f.family = l.family)
  group by 1, 2;

  with live as (
    select l.job_id, l.family, l.seniority
    from pg_temp._rf_live l
    where exists (select 1 from public.role_family_labels f where f.family = l.family)
  ), rows_in as (
    insert into public.role_family_profile
      (family, seniority, skill_id, jobs_with_skill, jobs_must_have, weighted_demand)
    select l.family, l.seniority, js.skill_id,
           count(*)::integer,
           count(*) filter (where coalesce(js.required_level, 2) >= 4)::integer,
           sum(coalesce(js.required_level, 2))::integer
    from live l join public.job_skills js on js.job_id = l.job_id
    group by l.family, l.seniority, js.skill_id
    returning 1
  )
  select count(*)::integer into v_profile from rows_in;

  return jsonb_build_object(
    'families', v_rows, 'skill_weights', v_weights,
    'profile_rows', v_profile, 'bands', v_bands, 'titles', v_titles,
    'refreshed_at', v_now
  );
end;
$function$;

-- ── 3. Search reads where a title is actually hired ─────────────────────────

create or replace function public.list_role_families(
  p_skill_ids integer[] default array[]::integer[],
  p_query     text      default null,
  p_limit     integer   default 6,
  p_families  text[]    default null,
  p_bands     text[]    default null
)
returns table (
  family              text,
  label               text,
  open_count          integer,
  matched_skill_count integer,
  top_skills          text[],
  matched_skills      text[],
  is_catch_all        boolean,
  bands               text[]
)
language sql
stable
security definer
set search_path = ''
as $$
  with caller as (
    select coalesce(p_skill_ids, array[]::integer[]) as skill_ids
  ), matched as (
    select w.family, w.weight, sk.display_name
    from public.role_family_skill_weights w
    join public.skills sk on sk.id = w.skill_id
    cross join caller c
    where w.skill_id = any(c.skill_ids)
      and nullif(btrim(sk.display_name), '') is not null
  ), fit as (
    select m.family,
           count(*)::integer as matched_skill_count,
           sum(m.weight::numeric) as covered,
           (array_agg(m.display_name order by m.weight desc, m.display_name asc))[1:6] as names
    from matched m
    group by m.family
  ), typed as (
    -- Only the search branch types anything; restore names families instead.
    select nullif(btrim(p_query), '') as q
    where p_families is null
  ), titled as (
    -- Families whose live titles have a word starting with what was typed, and
    -- how many live jobs carry such a title. The typed text is escaped, so a
    -- "c++" is matched as written, never read as a pattern.
    select t.family, sum(t.open_count)::integer as hits
    from typed
    join public.role_family_titles t
      on t.title ~* ('\m' || regexp_replace(typed.q, '([.^$*+?()\[\]{}|\\])', '\\\1', 'g'))
    where typed.q is not null
    group by t.family
  )
  select snap.family,
         snap.label,
         snap.open_count,
         coalesce(f.matched_skill_count, 0) as matched_skill_count,
         snap.top_skills,
         coalesce(f.names, array[]::text[]) as matched_skills,
         snap.is_catch_all,
         -- Which bands this direction belongs to, so a pick made through the
         -- (deliberately unscoped) search box can WIDEN the person's chosen
         -- fields instead of being refused by them.
         snap.bands
  from public.role_family_labels snap
  left join fit f on f.family = snap.family
  left join titled ti on ti.family = snap.family
  where case
    when p_families is not null then snap.family = any(p_families)
    when nullif(btrim(p_query), '') is not null then snap.label ilike '%' || btrim(p_query) || '%'
                                                  or snap.family ilike '%' || btrim(p_query) || '%'
                                                  or ti.family is not null
    else coalesce(f.matched_skill_count, 0) >= 1 and snap.weight_norm > 0
         -- Chosen bands narrow the SUGGESTIONS only. A family in no band at all
         -- (19 of them, 46 live jobs between them) stays out of a banded
         -- suggestion list and reachable through search, which is where a
         -- direction nobody can band belongs.
         and (p_bands is null or snap.bands && p_bands)
  end
  order by
    -- Typed query: a family they named comes first, then the family where most
    -- live jobs carry the title they typed. Restore: the caller re-orders into
    -- the user's own order. Suggestion: fit x volume.
    case when p_families is null and nullif(btrim(p_query), '') is not null
         then (snap.family ilike '%' || btrim(p_query) || '%')::integer
         else 0
    end desc,
    case when p_families is not null then snap.open_count::numeric
         when nullif(btrim(p_query), '') is not null then coalesce(ti.hits, 0)::numeric
         else (coalesce(f.covered, 0) / greatest(snap.weight_norm::numeric, 0.000001))
              * ln(1 + snap.open_count)
    end desc,
    snap.open_count desc,
    snap.family asc
  limit greatest(1, least(coalesce(p_limit, 6), 50));
$$;

-- Fill the new table now rather than at the next daily run.
select public.refresh_role_family_labels();
