# Skill Floor Queue — Stage A and Stage B bookkeeping off the `jobs` row
### S1 live 2026-12-09 (`20261209120000`, `20261209121000`) · S2 live 2026-12-15 (`20261215151000`) · measurements in ARCHITECTURE_READ_PATH.md §42–46

## The problem, measured

`jobs` holds two kinds of column, and they cost each other.

**Job facts** that the product reads everywhere. `role_family` is read in 36
backend files and 13 SQL functions and sits in 3 feed indexes. `main_skills`
is read in 24 files and `role_function` by the label crosstab. They belong on
the row.

**Pipeline bookkeeping** that one module reads: `has_skill_floor`,
`skill_floor_attempted_at`, `skill_floor_claimed_at`, `skill_floor_claimed_by`
(Stage A) and `skill_judged_at` (Stage B). Their only readers are
`app/services/skill_floor.py` and 9 SQL functions, all of them queue claims,
settles and counts. They carry 4 partial indexes on `jobs`
(`idx_jobs_missing_skill_floor`, `idx_jobs_skill_floor_pending`,
`idx_jobs_floorless_live`, `idx_jobs_awaiting_judgment`, ~15 MB).

Because the bookkeeping lives on `jobs`, every lease, verdict and count is a
read or write of the widest, most indexed table in the database (48 indexes,
298 MB, 2% of updates HOT):

- **Claim** writes 100 `jobs` rows per batch: 352–1,081 ms.
- **Settle** writes them again, and `skill_floor_attempted_at` is indexed, so
  that write is never HOT: 107–224 ms.
- **The dead-man's count** went blind on 2026-12-05. It had to read 10,562
  heap pages of `jobs` to count 14,920 backlog rows (§42).
- **Stage B's claim** writes `jobs` too, and its queue index is 11 MB of
  `jobs` that every floor write must maintain.

What this does not fix: a job's first floor still changes `role_family`, an
indexed job fact, so that one update stays non-HOT. That cost is bounded by
25-job statements (§45). Moving `role_family` off `jobs` would put a join in
every feed read, so it stays.

## The module

**Skill Floor Queue**: one table, `public.skill_floor_queue`, one row per job,
holding the whole Stage A → Stage B lifecycle. The interface Python sees does
not change. `skill_floor.py` calls the same RPCs with the same arguments and
gets the same rows back: `claim_skill_floor_lease`,
`settle_skill_floor_claims`, `count_jobs_awaiting_stage_a`,
`count_jobs_missing_skill_floor`, `claim_jobs_for_skill_judgment`,
`count_jobs_awaiting_judgment`, `release_skill_judgment_claim`. The seam is
those functions. Behind it the queue's state moves; in front of it nothing
moves.

```sql
create table public.skill_floor_queue (
    job_id       text primary key references public.jobs(job_id) on delete cascade,
    enqueued_at  timestamptz not null default now(),
    claimed_at   timestamptz,          -- Stage A lease
    claimed_by   text,
    attempted_at timestamptz,          -- Stage A verdict (written after the skills land)
    floored      boolean not null default false,  -- has job_skills rows; the job_skills trigger writes it
    judged_at    timestamptz           -- Stage B lease, then verdict
);
-- one partial index per question the queue answers
create index on public.skill_floor_queue (job_id) where attempted_at is null;                  -- Stage A work, the alarm
create index on public.skill_floor_queue (job_id) where floored is false;                      -- backlog count
create index on public.skill_floor_queue (job_id) where floored is true and judged_at is null; -- Stage B work
```

- **Enqueue.** An `AFTER INSERT` trigger on `jobs` inserts the queue row. Every
  writer is covered, including the scraper (another repo, inserting directly),
  the extension import and hosted posts.
- **Dequeue.** `on delete cascade`: an unloaded listing leaves the queue with
  its row.
- **Floored.** `refresh_job_role_family` (the `job_skills` statement trigger)
  sets `floored` on the queue in the statement that already updates
  `role_family` and `main_skills` on `jobs`.
- **Live.** The backlog count's `recommendable` joins `jobs` through
  `listing_is_live(job)` for the backlog rows only (~15k index probes). It is
  for the CLI, never the alarm.

## Slices

**S1 — expand and switch (additive, reversible).**
1. Create the table, its indexes and the enqueue trigger.
2. Copy the current bookkeeping, one row per existing job, from the five `jobs`
   columns. This is a schema move, not a backfill: no user's work is started
   and nothing is recomputed.
3. Re-point the 7 queue functions and the trigger at the table. While S1 is
   live the trigger still writes `jobs.has_skill_floor`: it is the same UPDATE
   as `role_family`, so it costs nothing extra.
4. Python: none. `skill_floor.py`, `closer.py` and the heartbeat already call
   the RPCs.

Proof, all in prod: claim and settle measured with the §43 harness; the
dead-man's count cold; a closer dry run; and one real drain (the next scrape
publish, or an extension save) showing jobs moving from enqueued to attempted
to floored in the table.

Rollback: re-apply each function's previous migration. The `jobs` columns are
still there and still current for everything except leases, which expire in
15 minutes.

**S2 — contract (live 2026-12-15, `20261215151000_skill_floor_queue_s2_contract.sql`).**
After S1 drained `9,101 / 9,101` post-S1 scraped jobs (`2026-12-14T01:50:43Z`,
`count_jobs_awaiting_stage_a() = 0`, `0` callers in `pg_stat_statements`),
dropped the remaining 4 Stage A bookkeeping columns (`has_skill_floor`,
`skill_floor_attempted_at`, `skill_floor_claimed_at`, `skill_floor_claimed_by`)
and 3 partial indexes (`idx_jobs_missing_skill_floor`,
`idx_jobs_skill_floor_pending`, `idx_jobs_floorless_live`, ~4.7 MB) from
`public.jobs` (Stage B's `skill_judged_at` was retired earlier on 2026-12-11).
Rollback is re-adding the columns and copying back from `public.skill_floor_queue`.

## Tests

- Migration test: the queue functions name `skill_floor_queue` and never write
  `public.jobs` except `role_function` on settle (a job fact).
- The enqueue trigger is `AFTER INSERT ON public.jobs`, and the cascade is in
  the table definition.
- The existing `test_skill_floor.py`, `test_skill_floor_alarm.py` and
  `test_notice_close_skill_floor_drain.py` keep passing unchanged. The Python
  interface did not move.

## Risks

- **Scraper ingest gains one narrow INSERT per job** through the trigger. It is
  measured as part of S1's proof.
- **A job inserted while S1 is being applied** could miss its queue row. The
  copy runs after the trigger exists, with `on conflict do nothing`, so the
  copy covers any gap.
- **Stage B has not run since 2026-10-27.** Its functions move anyway, so that
  one module owns the lifecycle. They are tested on the same proof run.
  (Retired 2026-12-11: its three functions, `judged_at`, `jobs.skill_judged_at`
  and their indexes are dropped; the queue's lifecycle ends at floored.)
