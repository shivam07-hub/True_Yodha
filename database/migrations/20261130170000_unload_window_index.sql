-- The unload window reads due closed listings in index order.
--
-- `list_due_closed_jobs` pages through due closed rows ordered by
-- (deletion_eligible_at, job_id) after a cursor. With no index in that order,
-- the first window (no cursor) bitmap-scanned every closed row and sorted them
-- for 75: 6,776 rows, 7,951 heap pages, 3.5 s cold and 8.9 s under load on
-- 2026-11-30, so the unload's first RPC crossed PostgREST's 8 s
-- statement_timeout and the drain died before it deleted anything. Every
-- unload run starts at that window.
--
-- A partial btree in the window's own order lets the LIMIT stop after 75 rows.
-- It covers closed rows only (about 10k), so it costs nothing on the live
-- corpus. CONCURRENTLY: built while the drain was writing to `jobs`; run it
-- outside a transaction.
--
-- Reversible: drop index concurrently if exists public.idx_jobs_unload_window;

create index concurrently if not exists idx_jobs_unload_window
    on public.jobs (deletion_eligible_at, job_id)
    where listing_confidence = 'closed' and deletion_eligible_at is not null;
