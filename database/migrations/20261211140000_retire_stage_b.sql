-- Stage B is retired (Shivam, 2026-12-11).
--
-- Stage B was a judgment pass (LM Studio, `workers/skill_judgment_cli.py`) that
-- was to re-level the skills Stage A floors. It never ran on a schedule and last
-- ran on 2026-08-07, over 23 jobs. It only ever read jobs that already had
-- skills, so the jobs with no description it was said to clear never reached
-- it. Its code left in the commit before this; this drops what only it read
-- or wrote:
--
--   * claim_jobs_for_skill_judgment, release_skill_judgment_claim,
--     count_jobs_awaiting_judgment (service_role only; no caller left);
--   * skill_floor_queue.judged_at and idx_skill_floor_queue_stage_b
--     (23 rows set);
--   * jobs.skill_judged_at and idx_jobs_awaiting_judgment (23 rows set; the
--     scraper never writes it; BACKLOG R14 had it on its drop list).
--
-- Kept: the 101 `job_skills` rows with evidence_source = 'judgment', and that
-- value in the check constraint. They are skills on jobs, read like any other.
--
-- Reverse: re-add the two columns (timestamptz, null) and recreate the three
-- functions and two indexes from 20261209121000 and 20260806i.

begin;

drop function if exists public.claim_jobs_for_skill_judgment(integer);
drop function if exists public.release_skill_judgment_claim(text[]);
drop function if exists public.count_jobs_awaiting_judgment();

drop index if exists public.idx_skill_floor_queue_stage_b;
alter table public.skill_floor_queue drop column if exists judged_at;

drop index if exists public.idx_jobs_awaiting_judgment;
alter table public.jobs drop column if exists skill_judged_at;

commit;

notify pgrst, 'reload schema';
