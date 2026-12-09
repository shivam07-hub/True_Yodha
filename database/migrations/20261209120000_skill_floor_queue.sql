-- The Skill Floor Queue: where a job stands in skill tagging, off the jobs row.
--
-- specs/ARCHITECTURE_SKILL_FLOOR_QUEUE.md, slice S1, part 1 of 2. This file
-- creates the table and the trigger that enqueues every new job. Part 2
-- (20261209121000) copies the current bookkeeping and moves the queue's
-- functions onto it.
--
-- Stage A's lease and verdict and Stage B's lease lived on `jobs`, the widest
-- and most indexed table: 48 indexes, 2% of updates HOT. So every claim and
-- settle was a `jobs` write (claim 352-1,081 ms, settle 107-224 ms per 100
-- jobs), and the dead-man's count read `jobs` heap pages until it went blind
-- (ARCHITECTURE_READ_PATH.md sections 42-45). Here one narrow row per job holds
-- the whole lifecycle: enqueued, leased, attempted, floored, judged.
--
-- Every writer of `jobs` is enqueued by the trigger, the scraper included.
-- The scraper is another repo inserting as service_role. The trigger fires
-- once per statement, so a scrape batch costs one INSERT ... SELECT.
--
-- Not readable by anon or authenticated: RLS is on and there is no policy.
-- service_role bypasses RLS.
--
-- Reversible: drop trigger trg_enqueue_skill_floor on public.jobs;
--             drop function private.enqueue_skill_floor();
--             drop table public.skill_floor_queue;

SET lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS public.skill_floor_queue (
    job_id       TEXT PRIMARY KEY REFERENCES public.jobs(job_id) ON DELETE CASCADE,
    enqueued_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    -- Stage A's lease: served again after 15 minutes, or at once to its owner.
    claimed_at   TIMESTAMPTZ,
    claimed_by   TEXT,
    -- Stage A's verdict, written only once the job's skills have landed.
    attempted_at TIMESTAMPTZ,
    -- The job has job_skills rows. refresh_job_role_family keeps it.
    floored      BOOLEAN NOT NULL DEFAULT FALSE,
    -- Stage B's lease, then its verdict.
    judged_at    TIMESTAMPTZ
);

COMMENT ON TABLE public.skill_floor_queue IS
    'Skill Floor Queue (CONTEXT.md): skill-tagging bookkeeping, one row per job. '
    'Read and written only by the queue functions; product reads use jobs.';

-- Reader: claim_skill_floor_lease, count_jobs_awaiting_stage_a (the dead-man).
CREATE INDEX IF NOT EXISTS idx_skill_floor_queue_stage_a
    ON public.skill_floor_queue (job_id)
    WHERE attempted_at IS NULL AND floored IS FALSE;

-- Reader: count_jobs_missing_skill_floor (the drain CLI's backlog report).
CREATE INDEX IF NOT EXISTS idx_skill_floor_queue_floorless
    ON public.skill_floor_queue (job_id)
    WHERE floored IS FALSE;

-- Reader: claim_jobs_for_skill_judgment, count_jobs_awaiting_judgment (Stage B).
CREATE INDEX IF NOT EXISTS idx_skill_floor_queue_stage_b
    ON public.skill_floor_queue (job_id)
    WHERE floored IS TRUE AND judged_at IS NULL;

ALTER TABLE public.skill_floor_queue ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.skill_floor_queue FROM anon, authenticated;

CREATE OR REPLACE FUNCTION private.enqueue_skill_floor()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
BEGIN
    INSERT INTO public.skill_floor_queue (job_id)
    SELECT n.job_id FROM new_jobs AS n
    ON CONFLICT (job_id) DO NOTHING;
    RETURN NULL;
END;
$function$;

REVOKE ALL ON FUNCTION private.enqueue_skill_floor() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_enqueue_skill_floor ON public.jobs;
CREATE TRIGGER trg_enqueue_skill_floor
    AFTER INSERT ON public.jobs
    REFERENCING NEW TABLE AS new_jobs
    FOR EACH STATEMENT
    EXECUTE FUNCTION private.enqueue_skill_floor();
