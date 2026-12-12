-- #75 T5: Retire `public.live_pile` (rarity weight + stem recall) now that
-- T2 (`public.title_scan`), T3 (RRF fusion), and T4 (`public.user_piles` cache)
-- have replaced every caller. `public.job_search_index` and its `title_words`
-- column stay intact because `public.title_scan` uses them for one-copy dedup.
-- Reversible by re-applying 20261211120000_pile_reads_title_only_jobs_once.sql.

drop function if exists public.live_pile(
  text[],
  text[],
  text[],
  integer,
  numeric,
  numeric,
  text[],
  integer
);
