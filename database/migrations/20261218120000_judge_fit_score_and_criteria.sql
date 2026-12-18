-- The judge's number, built from criteria it can show (`specs/ARCHITECTURE_JUDGE_CRITERIA.md`, slice J2).
--
-- Additive and reversible. Two nullable columns on `public.user_job_matches`:
--
--   fit_score  0–100, the score the v6 judge computes in code from its criteria.
--              People read it out of 10 with one decimal (`fit_bar.shown`).
--              A v6 row also writes `overall_score = fit_score / 20` through
--              `llm_ranker.verdict_columns`, so every read that filters or
--              orders on the stored 0–5 column keeps working.
--   criteria   The criteria behind it, each with the JD line and the CV line it
--              rests on: [{key, score, weight, evidence: {jd, cv}, decided_by}].
--
-- No row is written here and no row is changed: verdicts written before v6 keep
-- what they have and are read by `fit_bar` from `overall_score` (never backfill).
--
-- Reverse: alter table public.user_job_matches drop column criteria, drop column fit_score;

alter table public.user_job_matches
  add column if not exists fit_score smallint
    constraint user_job_matches_fit_score_range check (fit_score between 0 and 100),
  add column if not exists criteria jsonb;

comment on column public.user_job_matches.fit_score is
  'v6 judge fit, 0-100, computed in code from criteria (ARCHITECTURE_JUDGE_CRITERIA). Null on verdicts written before v6.';
comment on column public.user_job_matches.criteria is
  'v6 judge criteria with their JD and CV evidence. Null on verdicts written before v6.';

notify pgrst, 'reload schema';
