-- Per-direction career-ops title filter (#75 T1, 2026-12-13).
--
-- One row per (user, direction): track_id IS NULL (track_key = 0) is the
-- default profile direction; a non-null track_id belongs to a job_tracks row.
-- Written by one judgment-lane call when the direction is set or changed (or by
-- the returning-user forward pass — never backfilled), and editable by the user
-- as Include / Exclude / Seniority chips (`source = 'user'`).
--
-- Reverse:
--   drop table if exists public.direction_title_filters;

begin;

create table if not exists public.direction_title_filters (
    user_id uuid not null references public.user_profiles(id) on delete cascade,
    track_id bigint null references public.job_tracks(id) on delete cascade,
    track_key bigint generated always as (coalesce(track_id, 0)) stored,
    direction_hash text not null,
    positive text[] not null default array[]::text[],
    negative text[] not null default array[]::text[],
    seniority_boost text[] not null default array[]::text[],
    source text not null default 'judge' check (source in ('judge', 'user', 'fallback')),
    model text null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    primary key (user_id, track_key)
);

create index if not exists idx_direction_title_filters_track_id
    on public.direction_title_filters (track_id)
    where track_id is not null;

alter table public.direction_title_filters enable row level security;

drop policy if exists "direction_title_filters_select_own" on public.direction_title_filters;
create policy "direction_title_filters_select_own"
    on public.direction_title_filters
    for select
    to authenticated
    using ((select auth.uid()) = user_id);

drop policy if exists "direction_title_filters_insert_own" on public.direction_title_filters;
create policy "direction_title_filters_insert_own"
    on public.direction_title_filters
    for insert
    to authenticated
    with check ((select auth.uid()) = user_id);

drop policy if exists "direction_title_filters_update_own" on public.direction_title_filters;
create policy "direction_title_filters_update_own"
    on public.direction_title_filters
    for update
    to authenticated
    using ((select auth.uid()) = user_id)
    with check ((select auth.uid()) = user_id);

drop policy if exists "direction_title_filters_delete_own" on public.direction_title_filters;
create policy "direction_title_filters_delete_own"
    on public.direction_title_filters
    for delete
    to authenticated
    using ((select auth.uid()) = user_id);

revoke all on table public.direction_title_filters from public, anon;
grant select, insert, update, delete on table public.direction_title_filters to authenticated, service_role;

commit;

notify pgrst, 'reload schema';
