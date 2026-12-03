# Meaning order, part 2: job vectors (mostly built by the scraper repo)

**Architecture spec #70. Written 2026-12-02, rewritten 2026-12-03 after finding
the scraper's lane.** One of four: [#69 proof](ARCHITECTURE_MEANING_TEST.md) ·
**#70 job vectors** · [#71 person vector](ARCHITECTURE_PERSON_VECTOR.md) ·
[#72 meaning order live](ARCHITECTURE_MEANING_ORDER.md).

> **VERIFY IN CODE before building.** Paths are from `d4910dcc` (this repo) and
> `myro-job-scraper` as of 2026-12-03.

---

## 1 · What exists, 2026-12-03

The 2026-12-02 draft said jobs had no vector. That read only the `public` schema.
**The scraper repo already embeds jobs**:

- **`private.job_embeddings`** (Supabase): `halfvec(768)`, `input_hash`, `model`,
  `version` (`job_search_v1`), status, claim token, attempts. 67,934 rows, 52,400
  embedded; **49,508 of 66,014 live jobs (75%)**.
- **Model:** `nomic-embed-text-v1.5` through **LM Studio on the laptop**, loopback
  only (`myro-job-scraper/scraper/config.py`, `resolve_job_embedding_config`).
  Free. Texts carry nomic task prefixes: documents via `build_job_embedding_text`,
  queries via `build_job_query_text` ("a Myro candidate/search description").
- **Worker:** `scraper/job_embedding_worker.py`, claim → embed → apply with hash
  and audit; run by the daily cycle (`--inference-only` also runs it).
- **Search:** `public.match_jobs_semantic(p_query_embedding, p_match_count ≤ 500,
  p_target_countries, p_include_remote, p_excluded_job_ids)`, HNSW cosine over
  active, not-closed jobs. **No family or level fence.**
- **Nothing in this repo reads any of it** (checked 2026-12-03).
- **The lane stalls with the laptop:** 546–1,567 embedded a day 11-23 → 11-30,
  **none on 12-01 or 12-02**.

## 2 · Consequence

A person's vector must come from **the same model with the query prefix**, or
distances mean nothing. Railway cannot reach the laptop's loopback LM Studio, so
where the person's vector is made is the open decision (Q1), and it decides
whether the job side stays on the laptop.

## 3 · Chunks (this repo)

| # | What | Done when |
|---|---|---|
| **V1** | A fenced search: `match_jobs_semantic` plus the family, country and level rules of `live_jobs_for_families`, followed companies first (#72 M0). One RPC, read-path budget held. | Returns the same live set as today's pile, in meaning order |
| **V2** | Coverage watch: a dead-man check that alerts when a day passes with no embeddings while live jobs lack one; the share of live jobs embedded in `/admin`. | Alert fires on a quiet day (tested by breaking it once) |
| **V3** | Jobs without a vector are read after the embedded ones, newest first, so a gap in coverage never hides a job. | Unit test with a mixed pile |

## 4 · Decided (Shivam, 2026-12-03)

- **The laptop makes both job and person vectors** with LM Studio and
  `nomic-embed-text-v1.5`. "We want to reduce our token cost as much as possible,
  and that's why we're using LM Studio." No OpenRouter embeddings for matching.
- **Accepted cost of that choice:** vectors arrive only when the laptop runs. A
  job or person without one is read newest-first (V3, #71 P3), and V2 alerts
  when the lane goes quiet.
