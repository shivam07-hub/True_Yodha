-- The Preparation ladder's rooms, with whether each listing is down.
--
-- ARCHITECTURE_ONE_PREP.md P5 gives every saved job a room. A saved job whose
-- listing has closed is nothing to prepare for (you cannot apply), and the
-- Collection Record already drops it (`listing_liveness.is_down`). The ladder's
-- first read (`get_application_rooms`) carried only job_id, status and company:
-- `job_applications` has no FK to `jobs`, so PostgREST cannot embed the
-- listing, and a second read would push the request past its round-trip
-- budget. This function is that same first read, joined in SQL: one round trip.
--
-- `down` is `listing_liveness.is_down` word for word: `is_active` false, or
-- the confidence `closed` / `likely_closed`. A job with no row is not down
-- ("absence is not a close").
--
-- security definer: `jobs` RLS hides a closed listing from `authenticated`, so
-- an invoker join could not see the very rows it has to mark down. The body
-- reads only the caller's own applications (`auth.uid()`), so it can return
-- nothing that is not theirs.
--
-- Reverse: drop function public.prep_rooms();

begin;

create or replace function public.prep_rooms()
returns table(job_id text, status text, company text, down boolean)
language sql
stable
security definer
set search_path to ''
as $$
    select a.job_id::text,
           a.status::text,
           a.job_snapshot ->> 'company_name' as company,
           coalesce(j.is_active is false or j.listing_confidence in ('closed', 'likely_closed'), false) as down
      from public.job_applications a
      left join public.jobs j on j.job_id = a.job_id
     where a.user_id = auth.uid();
$$;

revoke all on function public.prep_rooms() from public, anon;
grant execute on function public.prep_rooms() to authenticated;

commit;

notify pgrst, 'reload schema';
