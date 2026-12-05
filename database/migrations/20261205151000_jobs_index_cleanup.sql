-- Thirteen indexes on `jobs` and `job_skills` that no reader needs.
--
-- Every write that changes an indexed column of a job is not HOT, so it adds
-- an entry to every index on `jobs`. Only 2% of `jobs` updates are HOT. Before
-- this migration `jobs` carried 58 indexes, 378 MB against a 209 MB heap, 9 of
-- them GIN. A Stage A chunk of 100 jobs dirtied 567 pages and took 1.9-3.8 s
-- (ARCHITECTURE_READ_PATH.md section 43). Ingest, the verifier, enrichment,
-- settle and unload all pay the same cost on every write.
--
-- Each index below is a duplicate of another index, or has no reader. Readers
-- were checked three ways on 2026-12-05: the live SQL function bodies
-- (pg_proc), backend/app, and pg_stat_statements since 2026-07-12.
--
-- jobs, GIN:
--   idx_jobs_job_title_trgm         30 MB  coalesce(job_title,'') trigram. Its one reader,
--                                          search_live_jobs, spells the bare column since
--                                          20261205150000 (job_title is NOT NULL);
--                                          idx_jobs_job_title_trgm_all serves it.
--   idx_jobs_company_name_trgm      14 MB  partial twin of idx_jobs_company_name_trgm_all;
--                                          an ILIKE cannot prove btrim(company_name) <> ''
--                                          (READ_PATH_PLAYBOOK trap 1). 6 scans, last 2026-08-05.
--   idx_jobs_role_domain_trgm       11 MB  no reader in SQL or app code; last scan 2026-10-11.
--   idx_jobs_location_city_trgm      7 MB  no reader: place search reads
--                                          job_search_index.search_blob (20261124090000).
--   idx_jobs_location_country_trgm   3 MB  same.
--   idx_jobs_locations_gin           1 MB  no array filter on `locations` anywhere; last scan 2026-09-23.
--   idx_jobs_location_states_gin     1 MB  0 scans since 2026-07-12. 20261015140000 kept it
--                                          because "the feed filters location_states"; the
--                                          feed reads the value off rows it already has
--                                          (match_credibility.py) and never filters by it.
-- jobs, btree, each a prefix of a composite the planner already prefers:
--   idx_jobs_company_active          5 MB  (company_name, is_active): last scan 2026-09-23.
--   idx_jobs_company_name            4 MB  (company_name) < idx_jobs_company_name_job_id.
--   idx_jobs_company_id              4 MB  (company_id) < idx_jobs_company_id_job_id, which
--                                          also serves the companies foreign key.
-- job_skills, btree:
--   idx_job_skills_job_id           16 MB  (job_id) < job_skills_job_id_skill_id_key (unique),
--                                          which also serves the ON DELETE CASCADE from jobs.
--   idx_job_skills_skill_id         11 MB  (skill_id) < idx_job_skills_skill_job, which also
--                                          serves the skills foreign key.
--   idx_job_skills_required_level   11 MB  10 scans since 2026-07-12; required_level has 5 values.
--
-- Applied 2026-12-05: `jobs` 58 -> 48 indexes, 378 -> 298 MB, GIN 9 -> 2;
-- `job_skills` 8 -> 5, 187 -> 150 MB. Same harness before and after (100 jobs,
-- rolled back): settle 166-224 -> 107-167 ms; the floor update's buffers
-- 13,074 -> 10,515. The Stage A write itself did not move (1,942-3,843 ms
-- before, 2,058-3,436 ms after). Its cost is cold btree leaves and heap pages,
-- not index count (ARCHITECTURE_READ_PATH.md section 44).
--
-- Not every index on `jobs` was created in this repo, and the scraper may
-- create its own. If one of these comes back, look there first.
--
-- CONCURRENTLY: no lock that blocks reads or writes. Run each statement outside
-- a transaction.
--
-- Reversible, one statement each:
--   create index concurrently idx_jobs_job_title_trgm on public.jobs using gin (coalesce(job_title, ''::text) gin_trgm_ops);
--   create index concurrently idx_jobs_company_name_trgm on public.jobs using gin (company_name gin_trgm_ops) where company_name is not null and btrim(company_name) <> ''::text;
--   create index concurrently idx_jobs_role_domain_trgm on public.jobs using gin (role_domain gin_trgm_ops);
--   create index concurrently idx_jobs_location_city_trgm on public.jobs using gin (location_city gin_trgm_ops);
--   create index concurrently idx_jobs_location_country_trgm on public.jobs using gin (location_country gin_trgm_ops);
--   create index concurrently idx_jobs_locations_gin on public.jobs using gin (locations);
--   create index concurrently idx_jobs_location_states_gin on public.jobs using gin (location_states);
--   create index concurrently idx_jobs_company_active on public.jobs (company_name, is_active);
--   create index concurrently idx_jobs_company_name on public.jobs (company_name);
--   create index concurrently idx_jobs_company_id on public.jobs (company_id);
--   create index concurrently idx_job_skills_job_id on public.job_skills (job_id);
--   create index concurrently idx_job_skills_skill_id on public.job_skills (skill_id);
--   create index concurrently idx_job_skills_required_level on public.job_skills (required_level);

drop index concurrently if exists public.idx_jobs_job_title_trgm;
drop index concurrently if exists public.idx_jobs_company_name_trgm;
drop index concurrently if exists public.idx_jobs_role_domain_trgm;
drop index concurrently if exists public.idx_jobs_location_city_trgm;
drop index concurrently if exists public.idx_jobs_location_country_trgm;
drop index concurrently if exists public.idx_jobs_locations_gin;
drop index concurrently if exists public.idx_jobs_location_states_gin;
drop index concurrently if exists public.idx_jobs_company_active;
drop index concurrently if exists public.idx_jobs_company_name;
drop index concurrently if exists public.idx_jobs_company_id;
drop index concurrently if exists public.idx_job_skills_job_id;
drop index concurrently if exists public.idx_job_skills_skill_id;
drop index concurrently if exists public.idx_job_skills_required_level;
