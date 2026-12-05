-- The Stage A backlog's live count, read from an index instead of the heap.
--
-- `count_jobs_missing_skill_floor()` counted its three numbers in one bitmap
-- heap scan of every floorless row: 14,920 rows on 10,562 of the 26,803 heap
-- pages on 2026-12-05 (4,827 rows on 2026-10-03). Stage A's tried-and-found-
-- nothing rows never leave that set until their listing closes, so the cost
-- grew with the backlog: 7.1 s cold, 2.2 s warm, and the server's 8 s
-- statement_timeout (57014) on the closer's 02:30 call that day.
--
-- `total` already reads `idx_jobs_missing_skill_floor` index-only. This is the
-- same set narrowed to live listings, so `recommendable` is index-only too
-- (`listing_is_live(job)` inlines to exactly this predicate,
-- ARCHITECTURE_READ_PATH.md §31). 14,242 rows,
-- 464 kB. CONCURRENTLY: run it outside a transaction.
--
-- Reversible: drop index concurrently if exists public.idx_jobs_floorless_live;

create index concurrently if not exists idx_jobs_floorless_live
    on public.jobs (job_id)
    where has_skill_floor is false and is_active is true and listing_confidence = 'active';
