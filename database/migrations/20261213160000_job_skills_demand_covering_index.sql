-- Covering index for `count_job_demand_for_skills` (`GET /jobs/my-skills/demand`
-- and scoring weighted demand). Previously `idx_job_skills_skill_job` covered
-- `(skill_id, job_id)` without `is_primary`, forcing tens of thousands of random
-- heap fetches (~6.1s on Micro for 15 top skills, triggering `slow_200` and
-- `capacity_503` timeouts). Reversible by dropping `idx_job_skills_skill_primary`.

CREATE INDEX IF NOT EXISTS idx_job_skills_skill_primary
  ON public.job_skills (skill_id, is_primary);

NOTIFY pgrst, 'reload schema';
