# Meaning order, part 4: the pile is read closest-first

**Architecture spec #72. Written 2026-12-02, decided 2026-12-03 in a grill with Shivam, from prod reads and
a code walk.** One of four: [#69 test](ARCHITECTURE_MEANING_TEST.md) ·
[#70 job vectors](ARCHITECTURE_JOB_VECTORS.md) · [#71 person vector](ARCHITECTURE_PERSON_VECTOR.md)
· **#72 meaning order live**. Amends ADR-0027 when built.

> **VERIFY IN CODE before building.** Paths are from `d4910dcc`.

---

## 1 · Today

`live_jobs_for_families` (SQL) → live jobs in the person's families, country and
level, newest verified first, at most 1,000 → `feed_warm.py` judges in that order
until 40 pass → Read more raises the target. See #69 §1 for what that misses.

## 2 · Decided

1. **Followed companies first (Shivam, 2026-12-02).** Live jobs at companies the
   person follows (`followed_companies`), inside their families, country and
   level, go to the front of the pile, **and are read even when the list is
   already full** (an exception to ADR-0027's stop). Same judge, same 3.5 bar:
   only the ones that fit reach the list. The card says "You follow {company}".
   45 real people follow at least one company today (140 follows, about 3 each).
   **This ships first (M0) and does not wait for the #69 test.**
2. **Then closest first.** Once #69 passes, the rest of the pile is ordered by
   cosine distance between the job vector (#70) and the person vector (#71),
   freshness breaking ties. The **1,000 freshest cut goes**: the candidate set is
   every live job in the families, the order picks which get read.
3. **Fence plus close neighbours (Shivam, 2026-12-03).** The person's target
   families are read first, in meaning order. Only once every job in them has
   been read do the closest jobs from **other** families come next, and only
   those at least as close as the least-close in-family job that cleared the bar
   for this person (so a neighbour is never further than a job that already fit).
   Each costs 1 coin like any judgment (#68), which is why neighbours wait.
4. **Unchanged:** country and level rules, one evaluation per (person, job)
   (ADR-0024), stop at 40, Read more.
4. **Fallback is today's order.** No person vector, or any job without a vector,
   falls back to freshest first for that job set. The list never empties because
   a vector is missing.
5. **Proven forward, half and half (#69, Shivam 2026-12-03).** Meaning order
   runs for half the people, newest-first for the other half, for two weeks; the
   order with the higher pass rate becomes the order for everyone, and the result
   is written into ADR-0027 as an amendment.

## 3 · Chunks

| # | What | Done when |
|---|---|---|
| **M0** | Followed-company jobs first, read even when the list is full, card tag. Independent of #69–#71. **Built 2026-12-03:** `matching/pile.py` is the one pile both the drain and the list read; `live_jobs_for_families` takes `p_companies` and `p_per_company` (10 newest per company, because three followed names in two families held 493 live jobs). | A follower with a full list gets a fitting followed-company job judged and shown on their next visit; one test per rule (`test_followed_pile.py`, `test_published_list.py`) |
| **M1** | SQL: `live_jobs_for_families` takes an optional person vector and orders by distance (the fenced search, #70 V1), followed companies still first. | `/read-path-perf` budget held on the largest family |
| **M2** | `feed_warm`, Read more and Match Run pass the person vector (#71 P3) for people in the meaning arm (#69 T1). | Both arms read correctly for their people |
| **M3** | After two weeks, #69 T3: the winning order for everyone, the other deleted, ADR-0027 amended. | One order left in the code |

## 4 · Question, closed in the 2026-12-03 grill

- **Q1 · Keep the role-family fence? Closed 2026-12-03:** fence plus close
  neighbours (§2.3).
