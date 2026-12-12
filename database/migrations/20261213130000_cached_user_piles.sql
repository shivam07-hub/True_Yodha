-- #75 T4: Cached ordered Pile per (person, track) so /market reads one row
-- (~10ms) and never runs title_scan or meaning ranking on an HTTP request.
-- Workers (feed_warm, Match Run) build and refresh this cache; writes to
-- direction, Title Filter chips, CV, or followed companies invalidate it.

create table if not exists public.user_piles (
  user_id uuid not null references auth.users(id) on delete cascade,
  track_id bigint null references public.job_tracks(id) on delete cascade,
  track_key bigint generated always as (coalesce(track_id, 0)) stored,
  pile_id text not null,
  followed_ids text[] not null default '{}',
  rest_ids text[] not null default '{}',
  followed_companies text[] not null default '{}',
  built_at timestamptz not null default now(),
  primary key (user_id, track_key)
);

comment on table public.user_piles is
  'Worker-built ordered job Pile per (user, track) for #75 T4. Read by GET /jobs/feed in one PK lookup; invalidated on direction/filter/CV/follows change.';

alter table public.user_piles enable row level security;

drop policy if exists "user_piles_select_own" on public.user_piles;
create policy "user_piles_select_own"
  on public.user_piles
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "user_piles_delete_own" on public.user_piles;
create policy "user_piles_delete_own"
  on public.user_piles
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "user_piles_service_role_all" on public.user_piles;
create policy "user_piles_service_role_all"
  on public.user_piles
  for all
  to service_role
  using (true)
  with check (true);
