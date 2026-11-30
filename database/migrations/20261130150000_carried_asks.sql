-- Carried Ask: what a job asked of a person outlives the listing.
--
-- Shivam, 2026-11-30: a listing the scraper has not seen for 30 days is removed
-- regardless; one found again by a later scrape comes back. Until today a
-- person's history held a closed listing forever: 10,175 sat in `jobs` on
-- 11-30, 7,725 of them unseen for 30+ days. And when a listing did go, its
-- `job_skills` rows went with it (ON DELETE CASCADE), so the skills a person
-- saved or applied to the job for were lost with it. A Prep room whose job was
-- deleted read its step 2 as CLEAR: `level_step` of no rows.
--
-- Now:
--   * `private.unload_holds` is the one definition of "a person's history holds
--     this listing": history, and seen by the scraper within 30 days. Both the
--     lister and the deleter ask it; they each spelled the rule before.
--   * `private.carry_asks` runs in `retire_closed_jobs` before the delete, while
--     `job_skills` still exists. Every person who saved or applied keeps the
--     job's levelled asks in `carried_asks`. A saved bookmark leaves the
--     person's list and they get one notice, updated in place while unread;
--     an application (applied, interviewing, ...) stays, as the record it is.
--   * `prep_rooms()` hands the Prep ladder those asks in its one round trip: a
--     room whose listing is gone reads its step 2 from them, and an unloaded
--     saved job comes back as a `carried` row for the rail.
--
-- No model anywhere (`test_unload_calls_no_model.py`); no backfill: the asks
-- are carried the moment a listing is retired, by the retirement itself.
--
-- Reverse: restore `list_due_closed_jobs` (20261130090000), `retire_closed_jobs`
-- (20261015083000) and `prep_rooms` (20261128130000); drop `carried_asks`,
-- `private.carry_asks`, `private.unload_holds`.

begin;

set local lock_timeout = '5s';

create table if not exists public.carried_asks (
    user_id uuid not null references auth.users(id) on delete cascade,
    job_id text not null,
    skill_id integer not null references public.skills(id),
    required_level smallint check (required_level between 1 and 4),
    is_primary boolean not null default false,
    job_title text,
    company_name text,
    carried_at timestamptz not null default now(),
    primary key (user_id, job_id, skill_id)
);

comment on table public.carried_asks is
    'Carried Ask: a levelled skill a job asked of a person who saved or applied to it, kept on the person after the listing is unloaded. Written only by private.carry_asks; read only through prep_rooms().';

-- Read through `prep_rooms()` (security definer) and written by the retirement:
-- no client reaches the table itself.
alter table public.carried_asks enable row level security;
revoke all on public.carried_asks from public, anon, authenticated;
grant all on public.carried_asks to service_role;


create or replace function private.unload_holds(p_job_id text, p_last_seen integer)
returns boolean
language sql
stable
set search_path to ''
as $$
    -- A person's history holds a closed listing only while the scraper has
    -- seen it in the last 30 days. Never scraped (`last_seen` null: a job
    -- saved from the extension) is the person's own and stays held.
    select (p_last_seen is null or to_date(p_last_seen::text, 'YYYYMMDD') >= current_date - 30)
       and (exists (select 1 from public.user_job_matches m where m.job_id = p_job_id)
         or exists (select 1 from public.job_applications a where a.job_id = p_job_id)
         or exists (select 1 from public.job_feedback_events f where f.job_id = p_job_id)
         or exists (select 1 from public.job_reports r where r.job_id = p_job_id));
$$;

revoke all on function private.unload_holds(text, integer) from public;


create or replace function private.carry_asks(p_job_id text)
returns void
language plpgsql
set search_path to ''
as $$
declare
    saver record;
    named text;
begin
    -- 1. The asks move onto every person who saved or applied to the job.
    insert into public.carried_asks (
        user_id, job_id, skill_id, required_level, is_primary, job_title, company_name
    )
    select distinct on (a.user_id, s.skill_id)
           a.user_id, s.job_id, s.skill_id, s.required_level, coalesce(s.is_primary, false),
           j.job_title, j.company_name
      from public.job_applications a
      join public.job_skills s on s.job_id = a.job_id
      join public.jobs j on j.job_id = a.job_id
     where a.job_id = p_job_id
     order by a.user_id, s.skill_id, s.required_level desc nulls last
    on conflict (user_id, job_id, skill_id) do update
       set required_level = excluded.required_level,
           is_primary = excluded.is_primary,
           carried_at = now();

    -- 2. A saved bookmark leaves the person's list; they are told once.
    for saver in
        select a.user_id, nullif(btrim(j.job_title), '') as title
          from public.job_applications a
          join public.jobs j on j.job_id = a.job_id
         where a.job_id = p_job_id
           and coalesce(a.status, 'saved') = 'saved'
    loop
        select string_agg(k.taxonomy_key, ', ')
          into named
          from (
              select sk.taxonomy_key
                from public.carried_asks c
                join public.skills sk on sk.id = c.skill_id
               where c.user_id = saver.user_id and c.job_id = p_job_id
               order by c.is_primary desc, c.required_level desc nulls last, sk.taxonomy_key
               limit 3
          ) as k;

        insert into public.user_notifications (
            user_id, kind, source_id, job_id, title, body, action_url, match_count, read_at, created_at
        )
        values (
            saver.user_id,
            'saved_jobs_unloaded',
            'saved_jobs_unloaded',
            p_job_id,
            coalesce(saver.title, 'A job you saved') || ' is off your list',
            'Not seen in 30 days.'
                || coalesce(' Its skills stay in your Prep: ' || named || '.', ''),
            '/preparations',
            1,
            null,
            now()
        )
        on conflict (user_id, kind, source_id) do update
           set match_count = case
                   when public.user_notifications.read_at is null
                   then coalesce(public.user_notifications.match_count, 1) + 1
                   else 1
               end,
               title = case
                   when public.user_notifications.read_at is null
                   then (coalesce(public.user_notifications.match_count, 1) + 1)::text
                        || ' saved jobs are off your list'
                   else excluded.title
               end,
               body = case
                   when public.user_notifications.read_at is null
                   then 'Not seen in 30 days. Their skills stay in your Prep.'
                   else excluded.body
               end,
               job_id = excluded.job_id,
               action_url = excluded.action_url,
               read_at = null,
               created_at = now();
    end loop;

    delete from public.job_applications a
     where a.job_id = p_job_id
       and coalesce(a.status, 'saved') = 'saved';
end;
$$;

revoke all on function private.carry_asks(text) from public;


CREATE OR REPLACE FUNCTION public.list_due_closed_jobs(
    p_limit integer DEFAULT 150,
    p_after_at timestamp with time zone DEFAULT NULL::timestamp with time zone,
    p_after_id text DEFAULT NULL::text
)
RETURNS TABLE(job_id text, deletion_eligible_at timestamp with time zone, deletable boolean)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
    SELECT w.job_id,
           w.deletion_eligible_at,
           NOT private.unload_holds(w.job_id, w.last_seen) AS deletable
      FROM (
          SELECT j.job_id, j.deletion_eligible_at, j.last_seen
            FROM public.jobs j
           WHERE j.listing_confidence = 'closed'
             AND j.deletion_eligible_at IS NOT NULL
             AND j.deletion_eligible_at <= NOW()
             AND COALESCE(j.quarantine_until, j.deletion_eligible_at) <= NOW()
             AND j.deletion_eligible_at >= COALESCE(p_after_at, '-infinity'::TIMESTAMPTZ)
             AND (j.deletion_eligible_at, j.job_id)
                 > (COALESCE(p_after_at, '-infinity'::TIMESTAMPTZ), COALESCE(p_after_id, ''))
           ORDER BY j.deletion_eligible_at, j.job_id
           LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 150), 1000))
      ) AS w
     ORDER BY w.deletion_eligible_at, w.job_id;
$function$;


CREATE OR REPLACE FUNCTION public.retire_closed_jobs(
    p_limit integer DEFAULT 500,
    p_job_ids text[] DEFAULT NULL::text[]
)
RETURNS TABLE(job_id text, deleted_at timestamp with time zone)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    candidate RECORD;
    snapshot JSONB;
    applications INTEGER;
    versions INTEGER;
    retired_at TIMESTAMPTZ;
    take INTEGER;
BEGIN
    IF p_limit < 1 OR p_limit > 5000 THEN
        RAISE EXCEPTION 'p_limit must be between 1 and 5000';
    END IF;
    IF p_job_ids IS NULL OR COALESCE(array_length(p_job_ids, 1), 0) = 0 THEN
        RAISE EXCEPTION 'p_job_ids required; archive the rows before retire_closed_jobs';
    END IF;
    take := LEAST(p_limit, array_length(p_job_ids, 1));

    FOR candidate IN
        SELECT j.*
          FROM public.jobs j
         WHERE j.listing_confidence = 'closed'
           AND j.deletion_eligible_at IS NOT NULL
           AND j.deletion_eligible_at <= NOW()
           AND COALESCE(j.quarantine_until, j.deletion_eligible_at) <= NOW()
           AND j.job_id = ANY (p_job_ids)
           AND NOT private.unload_holds(j.job_id, j.last_seen)
         ORDER BY j.deletion_eligible_at, j.job_id
         LIMIT take
         FOR UPDATE OF j SKIP LOCKED
    LOOP
        snapshot := private.job_snapshot_for(candidate.job_id);
        UPDATE public.job_applications SET job_snapshot = COALESCE(job_snapshot, snapshot)
         WHERE public.job_applications.job_id = candidate.job_id;
        UPDATE public.cv_versions SET job_snapshot = COALESCE(job_snapshot, snapshot)
         WHERE public.cv_versions.job_id = candidate.job_id;
        UPDATE public.cv_application_attempts SET job_snapshot = COALESCE(job_snapshot, snapshot)
         WHERE public.cv_application_attempts.job_id = candidate.job_id;
        UPDATE public.job_application_skill_targets SET job_snapshot = COALESCE(job_snapshot, snapshot)
         WHERE public.job_application_skill_targets.job_id = candidate.job_id;
        UPDATE public.job_application_milestones SET job_snapshot = COALESCE(job_snapshot, snapshot)
         WHERE public.job_application_milestones.job_id = candidate.job_id;

        SELECT COUNT(*) INTO applications FROM public.job_applications a WHERE a.job_id = candidate.job_id;
        SELECT COUNT(*) INTO versions FROM public.cv_versions v WHERE v.job_id = candidate.job_id;

        -- While `job_skills` still exists: the asks move onto the people who
        -- saved or applied, and a saved bookmark leaves their list.
        PERFORM private.carry_asks(candidate.job_id);

        INSERT INTO public.job_retirement_events (
            job_id, company_id, lifecycle_reason, closed_at,
            application_count, cv_version_count, source_run_id
        ) VALUES (
            candidate.job_id, candidate.company_id, candidate.confidence_reason, candidate.retired_at,
            applications, versions, candidate.last_source_run_id
        )
        RETURNING public.job_retirement_events.deleted_at INTO retired_at;

        DELETE FROM public.jobs j WHERE j.job_id = candidate.job_id;
        job_id := candidate.job_id;
        deleted_at := retired_at;
        RETURN NEXT;
    END LOOP;
END
$function$;


-- The ladder's first read, now also carrying what a gone listing asked.
-- `asks` is null while the listing exists (the ladder reads `job_skills`); once
-- it is gone, the person's carried asks in the matcher's row shape. A saved job
-- whose bookmark left with the listing comes back as a `carried` row, never a
-- room. Still one round trip, still the caller's own rows only.
drop function if exists public.prep_rooms();

create function public.prep_rooms()
returns table(job_id text, status text, company text, down boolean, asks jsonb)
language sql
stable
security definer
set search_path to ''
as $$
    with carried as (
        select c.job_id,
               max(c.company_name) as company,
               jsonb_agg(jsonb_build_object(
                   'job_id', c.job_id,
                   'is_primary', c.is_primary,
                   'required_level', c.required_level,
                   'skills', jsonb_build_object(
                       'taxonomy_key', s.taxonomy_key,
                       'practice_mode', s.practice_mode,
                       'skill_kind', s.skill_kind
                   )
               )) as asks
          from public.carried_asks c
          join public.skills s on s.id = c.skill_id
         where c.user_id = auth.uid()
         group by c.job_id
    )
    select a.job_id::text,
           a.status::text,
           a.job_snapshot ->> 'company_name' as company,
           coalesce(j.is_active is false or j.listing_confidence in ('closed', 'likely_closed'), false) as down,
           case when j.job_id is null then carried.asks end as asks
      from public.job_applications a
      left join public.jobs j on j.job_id = a.job_id
      left join carried on carried.job_id = a.job_id
     where a.user_id = auth.uid()
    union all
    select carried.job_id, 'carried', carried.company, true, carried.asks
      from carried
     where not exists (
         select 1 from public.job_applications a
          where a.user_id = auth.uid() and a.job_id = carried.job_id
     );
$$;

revoke all on function public.prep_rooms() from public, anon;
grant execute on function public.prep_rooms() to authenticated;

commit;

notify pgrst, 'reload schema';
