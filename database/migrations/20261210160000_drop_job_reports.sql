-- job_reports is retired. User reports of a dead listing go to
-- job_feedback_events; nothing in Myro or the scraper has written
-- job_reports since the 2026-06-13 job-intelligence work, and it held
-- 0 rows when dropped (Shivam, 2026-12-10). The scraper's probe, archive
-- export and guarded purge stop naming it in the same change.
--
-- The hold rule stops asking it first: unload_holds is LANGUAGE sql with a
-- string body, so Postgres does not track the dependency and DROP TABLE
-- would leave the function failing at its next call.

BEGIN;

CREATE OR REPLACE FUNCTION private.unload_holds(p_job_id text, p_last_seen integer)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path TO ''
AS $function$
    -- A person's history holds a closed listing only while the scraper has
    -- seen it in the last 30 days. Never scraped (`last_seen` null: a job
    -- saved from the extension) is the person's own and stays held.
    select (p_last_seen is null or to_date(p_last_seen::text, 'YYYYMMDD') >= current_date - 30)
       and (exists (select 1 from public.user_job_matches m where m.job_id = p_job_id)
         or exists (select 1 from public.job_applications a where a.job_id = p_job_id)
         or exists (select 1 from public.job_feedback_events f where f.job_id = p_job_id));
$function$;

DROP TABLE public.job_reports;

NOTIFY pgrst, 'reload schema';
COMMIT;
