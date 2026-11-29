-- Unload reads a bounded window of due closed listings, and only the service
-- role may run it.
--
-- list_unload_candidates returned the first N listings with no user history.
-- Listings a person has touched stay in jobs and sort first, so every call
-- walked past all of them: on 2026-11-30, 236 candidates cost 8,562 index rows
-- (8,326 held by user_job_matches) and 9.7s, past PostgREST's 8s
-- statement_timeout. The drain died at 17,400 of 42,600.
--
-- list_due_closed_jobs reads at most p_limit due closed rows after a
-- (deletion_eligible_at, job_id) cursor and says of each whether it may go.
-- The caller archives the deletable ones and moves the cursor to the last row
-- read, so one drain reads each held listing once. retire_closed_jobs still
-- re-checks every id against the same four tables before it deletes.
--
-- Both functions are SECURITY DEFINER and were executable by anon and
-- authenticated: anyone holding the public key could delete closed listings
-- without the disk archive. Only service-role code calls them.
--
-- Rollback: run the list_unload_candidates block of
-- 20261015083000_unload_skips_user_history.sql, then DROP FUNCTION
-- public.list_due_closed_jobs(INTEGER, TIMESTAMPTZ, TEXT).

BEGIN;

DROP FUNCTION IF EXISTS public.list_unload_candidates(INTEGER);

CREATE FUNCTION public.list_due_closed_jobs(
    p_limit INTEGER DEFAULT 150,
    p_after_at TIMESTAMPTZ DEFAULT NULL,
    p_after_id TEXT DEFAULT NULL
)
RETURNS TABLE(job_id TEXT, deletion_eligible_at TIMESTAMPTZ, deletable BOOLEAN)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT
        w.job_id,
        w.deletion_eligible_at,
        NOT EXISTS (
            SELECT 1 FROM public.user_job_matches m WHERE m.job_id = w.job_id
        )
        AND NOT EXISTS (
            SELECT 1 FROM public.job_applications a WHERE a.job_id = w.job_id
        )
        AND NOT EXISTS (
            SELECT 1 FROM public.job_feedback_events f WHERE f.job_id = w.job_id
        )
        AND NOT EXISTS (
            SELECT 1 FROM public.job_reports r WHERE r.job_id = w.job_id
        ) AS deletable
    FROM (
        SELECT j.job_id, j.deletion_eligible_at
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
$$;

COMMENT ON FUNCTION public.list_due_closed_jobs(INTEGER, TIMESTAMPTZ, TEXT) IS
    'Up to p_limit closed listings past their one-hour quarantine, after the cursor, oldest first; deletable is false when a person has history on the listing.';

REVOKE ALL ON FUNCTION public.list_due_closed_jobs(INTEGER, TIMESTAMPTZ, TEXT)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_due_closed_jobs(INTEGER, TIMESTAMPTZ, TEXT)
    TO service_role;

REVOKE ALL ON FUNCTION public.retire_closed_jobs(INTEGER, TEXT[])
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.retire_closed_jobs(INTEGER, TEXT[])
    TO service_role;

COMMIT;
