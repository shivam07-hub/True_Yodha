# Meaning order, part 1: the 90% test that decides whether it goes live

**Architecture spec #69. DRAFT 2026-12-02, written by Claude from prod reads and
a code walk.** One of four: **#69 test** · [#70 job vectors](ARCHITECTURE_JOB_VECTORS.md)
· [#71 person vector](ARCHITECTURE_PERSON_VECTOR.md) · [#72 meaning order live](ARCHITECTURE_MEANING_ORDER.md).

> **VERIFY IN CODE before building.** Paths are from `d4910dcc`.

---

## 1 · Why

"Picked for you" is not the 40 jobs that fit a person best. It is the first 40
that clear the bar in a pile ordered by **when the listing was last verified**:

- `live_jobs_for_families` (SQL) returns live jobs in the person's role families,
  country and level, `order by last_verified_live_at desc`, capped at **1,000**
  in the function itself.
- `feed_warm.py` judges that pile in order and stops when 40 clear 3.5 with
  Apply or Negotiate (ADR-0027, `published_list.LIST_FULL`).

Measured 2026-12-02 for one real target (Account Management, Business Consulting,
Business Strategy, IT Management; India): **2,587 live jobs**. The pile keeps the
1,000 freshest, so **1,587 are never considered**, and of the 1,000 the judge
reads only until 40 pass. Nothing about the person shapes the order except the
role families.

Shivam, 2026-12-02: order the pile by **meaning**, what the CV means against what
the job means, and it **must pass a 90% bar** before it decides anything.

Two earlier orders failed or were rejected (ADR-0027): skill overlap (0.44
correlation with the judge; rejected by Shivam, it lets overlap decide what the
judge reads) and a model triage (kept 43–75% of good jobs, gate is 90%).

## 2 · The test

**Answer key.** For each person in the sample, judge their **whole** pile (every
live job in their families, country and level, uncapped up to 1,500) with the
production judge (`get_judgment_provider`, the career-ops evaluation), against the
brief they have today. One verdict per (person, job), stored; the key never
changes between runs.

**Best possible list.** The person's 40 highest-scoring good jobs (≥3.5 and Apply
or Negotiate), ties broken by freshness. Call the 40th score the **bar**.

**What each order produces.** Read the pile in that order and stop at 40 good
jobs, exactly the live rule. Do it for meaning order and for today's
freshest-first.

**Score.** The share of jobs on the produced list that score at or above the bar,
i.e. that would have earned a place on the best possible list. Also report reads
spent to fill the list.

**Pass.** Meaning order scores **≥ 90%** pooled across the sample, **no person
below 75%**, and spends no more reads than freshest-first. Freshest-first is
reported beside it as the baseline. Embeddings are deterministic, so one run is
the result; a change to the text embedded (#70, #71) reruns it.

Scores fall on five values (2.8 / 3.2 / 3.8 / 4.2 / 4.8, ADR-0027), so the bar is
usually a tie value and many jobs share it. That is why the score asks "as good as
the best list's worst job", not "the same 40 jobs".

## 3 · Chunks

| # | What | Done when |
|---|---|---|
| **T1** | **Pick the sample.** Real people with a resolved family, a current CV and a pile of at least 200. Spread across families (broad ones like Business Strategy, narrow ones like Account Management). | List of N people, written into the script, no names in git |
| **T2** | **Judge the answer key.** Script `backend/scripts/meaning_replay.py --judge`; one verdict per (person, job) into a test table, never into `user_job_matches` (that table is what people see). | Every pile job has a verdict |
| **T3** | **Replay.** `meaning_replay.py --score` builds both lists from the key and prints the table: person, pile size, bar, meaning score, freshest score, reads each. | Table printed, result written into §4 |

Depends on #70 (job vectors) and #71 (person vector) for the meaning order.
T1–T2 can start before them.

## 4 · Result

Not run yet.

## 5 · Open questions for Shivam

- **Q1 · Sample size, which is AI spend.** Each pile job is one full judgment.
  Recommended: 10 people, about 7,000 judgments (piles run 200–1,500).
- **Q2 · Billing.** `llm_spender` sends scripts and evals to the free lanes. A key
  judged by a different model is not the judge people get. Recommended: a named
  exception for this one script, like the Mentor playbook's vectors, with the run
  capped at the Q1 number.
