-- Sector hiring panel skill hygiene: apply the same guards `refresh_skill_demand_snapshot`
-- already enforces (`skill_demand_domain_allow`, `skill_demand_skill_deny`, multi-employer
-- spread >= 2, and single-employer dominance <= 0.75) to `refresh_sector_panel()`.
--
-- Why (measured on prod 2026-12-13):
--   * `Business Requirements` (2,797 roles, Consulting) and `Business Objectives` (300 roles,
--     Consumer & Retail) were already denied in `skill_demand_skill_deny` as JD headers,
--     but `refresh_sector_panel()` never joined the denylist.
--   * `Hormone Replacement Therapy` (226 roles, Consumer & Retail) and `APL (Programming Language)`
--     (85 roles, Energy & Resources) came 100% from 1 employer's acronym/boilerplate template
--     (spread = 1, top_company_share = 1.000).
--   * `Transformation (Genetics)` (1,698 roles across 15 consulting firms) and
--     `Track (Rail Transport)` (387 consulting + 69 energy roles) are homonym false positives
--     lifted from "business/digital transformation" and "track record / fast-track".
--
-- Additive and reversible: seeds two verified homonym false positives into
-- `skill_demand_skill_deny` and replaces `public.refresh_sector_panel()` in place.

insert into public.skill_demand_skill_deny (skill_id, reason)
select s.id, v.reason
from (values
  ('Transformation (Genetics)', 'Homonym false positive from "digital/business transformation", not genetics'),
  ('Track (Rail Transport)',    'Homonym false positive from "track record / fast-track", not rail transport')
) as v(taxonomy_key, reason)
join public.skills s on s.taxonomy_key = v.taxonomy_key
on conflict (skill_id) do nothing;

create or replace function public.refresh_sector_panel()
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_method          text := 'sector-panel-v1';
  v_min_roles       integer := 100;
  v_min_employers   integer := 5;
  v_min_skill_cos   integer := 2;
  v_max_co_share    numeric := 0.75;
  v_rows            integer;
  v_sectors_tracked integer;
  v_live_tracked    integer;
begin
  create temp table _sp_live on commit drop as
  select
    nullif(btrim(j.industry_group), '') as sector,
    j.job_id,
    j.company_name,
    j.role_family,
    j.career_band,
    (j.ingested_at > now() - interval '30 days') as is_new
  from jobs j
  where public.listing_is_live(j)
    and nullif(btrim(j.industry_group), '') is not null;

  create index on _sp_live (sector);
  create index on _sp_live (job_id);

  select count(distinct sector), count(*) into v_sectors_tracked, v_live_tracked from _sp_live;

  create temp table _sp_base on commit drop as
  select
    sector,
    count(*)::int                                   as live_roles,
    count(distinct company_name)::int               as employers,
    count(*) filter (where is_new)::int             as new_roles_30d,
    count(distinct role_family)::int                as role_families
  from _sp_live
  group by sector
  having count(*) >= v_min_roles
     and count(distinct company_name) >= v_min_employers;

  create temp table _sp_skill_co on commit drop as
  select
    l.sector,
    sk.display_name,
    l.company_name,
    count(distinct js.job_id)::int as co_roles
  from _sp_live l
  join _sp_base b on b.sector = l.sector
  join job_skills js on js.job_id = l.job_id
  join skills sk on sk.id = js.skill_id
  join skill_demand_domain_allow da on da.l1_domain = sk.l1_domain
  left join skill_demand_skill_deny dn on dn.skill_id = sk.id
  where dn.skill_id is null
  group by l.sector, sk.display_name, l.company_name;

  create temp table _sp_top_skills on commit drop as
  select
    sector,
    display_name,
    sum(co_roles)::int as roles
  from _sp_skill_co
  group by sector, display_name
  having count(distinct company_name) >= v_min_skill_cos
     and (max(co_roles)::numeric / nullif(sum(co_roles), 0)) <= v_max_co_share;

  create index on _sp_top_skills (sector, roles desc);

  delete from sector_panel_snapshot;

  insert into sector_panel_snapshot (
    sector, live_roles, employers, new_roles_30d, role_families, new_share,
    top_roles, top_skills, seniority_mix, still_advertised_rate,
    sectors_tracked, live_roles_tracked, method_version, computed_at
  )
  select
    b.sector,
    b.live_roles,
    b.employers,
    b.new_roles_30d,
    b.role_families,
    round(b.new_roles_30d::numeric / nullif(b.live_roles, 0), 3),
    coalesce((
      select jsonb_agg(jsonb_build_object('name', r.role_family, 'roles', r.n) order by r.n desc)
      from (
        select role_family, count(*) n
        from _sp_live l
        where l.sector = b.sector and nullif(btrim(l.role_family), '') is not null
        group by role_family order by n desc limit 8
      ) r
    ), '[]'::jsonb),
    coalesce((
      select jsonb_agg(jsonb_build_object('name', s.display_name, 'roles', s.roles) order by s.roles desc)
      from (
        select display_name, roles
        from _sp_top_skills ts
        where ts.sector = b.sector
        order by roles desc limit 10
      ) s
    ), '[]'::jsonb),
    coalesce((
      select jsonb_agg(jsonb_build_object('band', m.career_band, 'roles', m.n) order by m.n desc)
      from (
        select career_band, count(*) n
        from _sp_live l
        where l.sector = b.sector and nullif(btrim(l.career_band), '') is not null
        group by career_band
      ) m
    ), '[]'::jsonb),
    (select g.still_advertised_rate
       from ghost_index_snapshot g
      where g.scope = 'sector' and g.period = 'all' and g.scope_key = b.sector),
    v_sectors_tracked,
    v_live_tracked,
    v_method,
    now()
  from _sp_base b;

  get diagnostics v_rows = row_count;
  return jsonb_build_object('rows', v_rows, 'method', v_method,
                            'sectors_tracked', v_sectors_tracked);
end;
$function$;

revoke all on function public.refresh_sector_panel() from public, anon, authenticated;
grant execute on function public.refresh_sector_panel() to service_role;

notify pgrst, 'reload schema';
