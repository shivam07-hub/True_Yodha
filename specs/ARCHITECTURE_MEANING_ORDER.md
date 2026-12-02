# Meaning order, part 4: the pile is read closest-first

**Architecture spec #72. DRAFT 2026-12-02, written by Claude from prod reads and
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
3. **Unchanged:** the role-family fence, country and level rules, one evaluation
   per (person, job) (ADR-0024), stop at 40, Read more.
4. **Fallback is today's order.** No person vector, or any job without a vector,
   falls back to freshest first for that job set. The list never empties because
   a vector is missing.
5. **Switched on only by the #69 result.** A flag holds meaning order off until
   the replay passes; the result and the date are written into ADR-0027 as an
   amendment.

## 3 · Chunks

| # | What | Done when |
|---|---|---|
| **M0** | Followed-company jobs first, read even when the list is full, card tag. Independent of #69–#71. | A follower with a full list gets a fitting followed-company job judged and shown on their next visit; one test per rule |
| **M1** | SQL: `live_jobs_for_families` takes an optional person vector and orders by distance (V4 helper from #70), followed companies still first. | `/read-path-perf` budget held on the largest family |
| **M2** | `feed_warm`, Read more and Match Run pass the person vector (#71 P3). Behind the flag. | Replay and live order agree on the same person |
| **M3** | Flag on after #69 passes. ADR-0027 amended. | Measured a week later: reads per 40 good jobs, list score against the #69 bar on real lists |

## 4 · Open question for Shivam

- **Q1 · Keep the role-family fence?** Meaning could also find jobs whose
  role-family label is wrong. Recommended: keep the fence for launch; test
  "fence off" as a separate row in the #69 replay before deciding.
