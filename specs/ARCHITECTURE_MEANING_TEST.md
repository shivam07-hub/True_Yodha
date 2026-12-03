# Meaning order, part 1: proven forward, half and half for two weeks

**Architecture spec #69. Written 2026-12-02, decided 2026-12-03 by Shivam in a
grill.** One of four: **#69 proof** · [#70 job vectors](ARCHITECTURE_JOB_VECTORS.md)
· [#71 person vector](ARCHITECTURE_PERSON_VECTOR.md) · [#72 meaning order live](ARCHITECTURE_MEANING_ORDER.md).

> **VERIFY IN CODE before building.** Paths are from `d4910dcc`.

---

## 1 · Why

"Picked for you" is not the 40 jobs that fit a person best. It is the first 40
that clear the bar in a pile ordered by **when the listing was last verified**:

- `live_jobs_for_families` (SQL) returns live jobs in the person's role families,
  country and level, `order by last_verified_live_at desc`, capped at **1,000**
  inside the function.
- `feed_warm.py` judges that pile in order and stops when 40 clear 3.5 with
  Apply or Negotiate (ADR-0027, `published_list.LIST_FULL`).

Measured 2026-12-02 for one real four-family target (Account Management,
Business Consulting, Business Strategy, IT Management; India): **2,587 live
jobs**, so 1,587 are never considered. Since 2026-10-20 only **14.6%** of judged
jobs pass, so a full list takes about **270 judgments** (~$0.27 per person per
pass at ~$0.001 a judgment, Claude's estimate; per-call cost is not recorded).

## 2 · Decided (Shivam, 2026-12-03)

1. **No answer key, no replay.** The 2026-12-02 draft proposed fully judging ten
   people's piles (~7,000 judgments, ~$7) before going live. Shivam: "no need to
   test, keep working forward only." The proof comes from real reads.
2. **Half and half for two weeks.** Once #70 and #71 exist, each person's pile is
   assigned to meaning order or newest-first (stable per person, 50/50). After two
   weeks the order with the higher **pass rate** (judged jobs that clear the bar)
   becomes the order for everyone, and the loser's code is deleted.
3. **What is reported, per arm:** pass rate (baseline 14.6%), judgments per full
   list (baseline ~270), and the share of picks that get saved or tailored. All
   three come from rows Myro already writes (`user_job_matches`,
   `core_loop_events`); nothing extra is judged.
4. **The 90% bar Shivam set on 2026-12-02 is replaced** by this comparison: the
   bar needed an answer key, which this decision drops.

## 3 · Chunks

| # | What | Done when |
|---|---|---|
| **T1** | Arm assignment: a stable hash of `user_id` picks the arm; stored on the person so the read path never recomputes it. Forward only: assigned the first time the pile is read after #72 M2 ships. | Every reader (drain, Read more, Myro Search) reads the same arm for a person |
| **T2** | `backend/scripts/meaning_trial.py`: the three numbers per arm, real users only. | Prints the table; first read written into §4 |
| **T3** | The call after two weeks: winner for everyone, loser deleted, ADR-0027 amended. | One order left in the code |

## 4 · Result

Not started.
