-- R1: Move `top_companies_at` onto a Tier-0 snapshot (`company_scope_counts_snapshot`)
-- refreshed on the hourly `company_directory` snapshot lease via `refresh_company_scope_counts()`.
--
-- Before (live Micro 2026-12-13):
--   top_companies_at('city', 'Bengaluru', 8, 'roles') -> 4,007 ms cold / 3,201 ms warm
--   (921 ms planning across 47 jobs indexes, 2,513-4,281 buffers / ~34 MB touched).
-- Entire corpus holds ~3,564 (city, company) + ~271 (industry_group, company) = ~3,835 rows.
-- Also raises transaction-local work_mem inside `run_snapshot_sql_refresh()` to 16MB
-- to stop Micro temp-file spills (8.9M temp blocks in pg_stat_statements).
--
-- Additive and reversible. Unlocks dropping `idx_jobs_live_industry_company` (23.9 MB)
-- and `idx_jobs_live_city_company` (18.0 MB) in post-deploy cleanup Script B2.

create table if not exists public.company_scope_counts_snapshot (
    kind             text        not null check (kind in ('city', 'industry')),
    scope_value      text        not null,
    company_name     text        not null,
    open_count       integer     not null,
    location_country text,
    max_seen         integer,
    refreshed_at     timestamptz not null default now(),
    primary key (kind, scope_value, company_name)
);

alter table public.company_scope_counts_snapshot enable row level security;

revoke all on table public.company_scope_counts_snapshot from public, anon, authenticated;
grant select on table public.company_scope_counts_snapshot to service_role;

create index if not exists idx_company_scope_counts_roles
    on public.company_scope_counts_snapshot (kind, scope_value, open_count desc, company_name)
    include (location_country, max_seen);

create index if not exists idx_company_scope_counts_seen
    on public.company_scope_counts_snapshot (kind, scope_value, max_seen desc nulls last, open_count desc, company_name)
    include (location_country);

create or replace function public.refresh_company_scope_counts()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_now        timestamptz := now();
    v_scope_rows integer;
    v_zeroed     integer;
begin
    perform pg_catalog.set_config('work_mem', '16MB', true);

    with live_scope as materialized (
        select
            btrim(j.company_name) as company_name,
            nullif(btrim(j.location_city), '') as location_city,
            nullif(btrim(j.industry_group), '') as industry_group,
            nullif(btrim(j.location_country::text), '') as location_country,
            nullif(greatest(coalesce(j.last_seen, 0), coalesce(j.first_seen, 0)), 0) as seen
        from public.jobs as j
        where public.listing_is_live(j)
          and nullif(btrim(j.company_name), '') is not null
    ), scope_raw as (
        select 'city'::text as kind, location_city as scope_value, company_name, location_country, seen
        from live_scope
        where location_city is not null
        union all
        select 'industry'::text as kind, industry_group as scope_value, company_name, location_country, seen
        from live_scope
        where industry_group is not null
    ), scope_country as (
        select distinct on (kind, scope_value, company_name)
            kind, scope_value, company_name, location_country
        from (
            select kind, scope_value, company_name, location_country, count(*) as c
            from scope_raw
            where location_country is not null
            group by 1, 2, 3, 4
        ) ranked
        order by kind, scope_value, company_name, c desc, location_country
    ), scope_fresh as (
        select
            r.kind,
            r.scope_value,
            r.company_name,
            count(*)::integer as open_count,
            sc.location_country,
            max(r.seen)::integer as max_seen
        from scope_raw r
        left join scope_country sc
          on sc.kind = r.kind
         and sc.scope_value = r.scope_value
         and sc.company_name = r.company_name
        group by r.kind, r.scope_value, r.company_name, sc.location_country
    ), scope_upserted as (
        insert into public.company_scope_counts_snapshot (
            kind, scope_value, company_name, open_count, location_country, max_seen, refreshed_at
        )
        select kind, scope_value, company_name, open_count, location_country, max_seen, v_now
        from scope_fresh
        on conflict (kind, scope_value, company_name) do update
          set open_count = excluded.open_count,
              location_country = excluded.location_country,
              max_seen = excluded.max_seen,
              refreshed_at = excluded.refreshed_at
        returning 1
    )
    select count(*)::integer into v_scope_rows from scope_upserted;

    update public.company_scope_counts_snapshot
       set open_count = 0,
           refreshed_at = v_now
     where open_count > 0
       and refreshed_at <> v_now;
    get diagnostics v_zeroed = row_count;

    return jsonb_build_object(
        'scope_rows', v_scope_rows,
        'dormant', v_zeroed,
        'refreshed_at', v_now
    );
end;
$$;

revoke all on function public.refresh_company_scope_counts() from public, anon, authenticated;
grant execute on function public.refresh_company_scope_counts() to service_role;

create or replace function public.top_companies_at(
    p_kind  text,
    p_value text,
    p_limit integer default 8,
    p_sort  text    default 'roles'
)
returns table(
    company_name     text,
    open_count       integer,
    location_country text,
    max_seen         integer
)
language plpgsql
stable
set search_path = ''
as $$
declare
    v_limit integer := greatest(1, least(coalesce(p_limit, 8), 20));
begin
    if p_kind not in ('city', 'industry') or nullif(btrim(coalesce(p_value, '')), '') is null then
        return;
    end if;

    if p_sort = 'last_seen' then
        return query
        select s.company_name, s.open_count, s.location_country, s.max_seen
        from public.company_scope_counts_snapshot s
        where s.kind = p_kind
          and s.scope_value = p_value
          and s.open_count > 0
        order by s.max_seen desc nulls last, s.open_count desc, s.company_name
        limit v_limit;
    else
        return query
        select s.company_name, s.open_count, s.location_country, s.max_seen
        from public.company_scope_counts_snapshot s
        where s.kind = p_kind
          and s.scope_value = p_value
          and s.open_count > 0
        order by s.open_count desc, s.company_name
        limit v_limit;
    end if;
end;
$$;

revoke all on function public.top_companies_at(text, text, integer, text) from public, anon, authenticated;
grant execute on function public.top_companies_at(text, text, integer, text) to service_role;

create or replace function public.run_snapshot_sql_refresh(
    p_task text,
    p_trigger text default 'cron'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_claimed boolean;
  v_result jsonb;
  v_rows integer;
begin
  if p_task not in (
    'skill_demand', 'job_search', 'ghost_index', 'sector_panel',
    'role_families', 'skill_closeness', 'company_pulse', 'company_directory',
    'public_provenance', 'company_skill_demand'
  ) then
    raise exception 'unsupported SQL snapshot refresh task: %', p_task;
  end if;

  v_claimed := public.claim_snapshot_refresh(p_task, p_trigger, 900);
  if not v_claimed then
    return jsonb_build_object('task', p_task, 'status', 'skipped');
  end if;

  begin
    perform pg_catalog.set_config('work_mem', '16MB', true);

    if p_task = 'skill_demand' then
      select coalesce(to_jsonb(r), '{}'::jsonb)
        into v_result
        from public.refresh_skill_demand_snapshot() r;
    elsif p_task = 'ghost_index' then
      select public.refresh_ghost_index() into v_result;
    elsif p_task = 'sector_panel' then
      select public.refresh_sector_panel() into v_result;
    elsif p_task = 'role_families' then
      select public.refresh_role_family_labels() into v_result;
      v_result := v_result || jsonb_build_object(
        'core_skills', public.refresh_direction_core_skills() -> 'families'
      );
    elsif p_task = 'skill_closeness' then
      select public.refresh_skill_closeness() into v_result;
    elsif p_task = 'company_pulse' then
      select public.refresh_company_pulse() into v_result;
    elsif p_task = 'company_directory' then
      select public.refresh_company_directory() into v_result;
      v_result := v_result || jsonb_build_object(
        'scope_rows', (public.refresh_company_scope_counts() -> 'scope_rows')
      );
    elsif p_task = 'public_provenance' then
      select public.refresh_public_provenance() into v_result;
    elsif p_task = 'company_skill_demand' then
      select public.refresh_company_skill_demand() into v_result;
    else
      select public.refresh_job_search_index() into v_rows;
      v_result := jsonb_build_object('rows', v_rows);
    end if;

    perform public.finish_snapshot_refresh(p_task, true, v_result, null);
    return jsonb_build_object('task', p_task, 'status', 'succeeded', 'result', v_result);
  -- `others` does not match query_canceled. A statement timeout used to escape
  -- this handler, roll the claim back with the work, and leave the task
  -- 'pending' for the next hourly run to repeat.
  exception when others or query_canceled then
    perform public.finish_snapshot_refresh(p_task, false, '{}'::jsonb, sqlerrm);
    raise warning 'snapshot refresh failed task=% error=%', p_task, sqlerrm;
    return jsonb_build_object('task', p_task, 'status', 'failed', 'error', sqlerrm);
  end;
end;
$$;

notify pgrst, 'reload schema';
