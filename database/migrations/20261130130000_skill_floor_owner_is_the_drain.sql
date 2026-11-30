-- The Stage A lease owner is the drain's own RQ job id, not the scrape run id.
--
-- `skill_floor_pipeline._enqueue` now gives every drain an owner:
-- `scrape:<run id>` for a landed scrape, `boot:<deployment>:<replica>` for a
-- worker boot. A boot drain used to claim with no owner, and
-- `skill_floor_claimed_by = NULL` matches nothing, so its RQ retry could never
-- take back a batch it failed in. On 2026-11-29 that left 183 jobs leased by
-- nobody for 48 minutes. Only the column comment changes here.
--
-- Rollback: restore the comment from 20261003120000_skill_floor_claim_lease.sql.

COMMENT ON COLUMN public.jobs.skill_floor_claimed_by IS
    'Stage A lease owner: the drain''s RQ job id (scrape:<run id> or boot:<deployment>:<replica>). The same owner, i.e. RQ''s retry of that drain, may reclaim its own unsettled lease at once.';
