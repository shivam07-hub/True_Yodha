# Meaning order, part 2: every live job gets a meaning vector

**Architecture spec #70. DRAFT 2026-12-02, written by Claude from prod reads and
a code walk.** One of four: [#69 test](ARCHITECTURE_MEANING_TEST.md) · **#70 job
vectors** · [#71 person vector](ARCHITECTURE_PERSON_VECTOR.md) · [#72 meaning order live](ARCHITECTURE_MEANING_ORDER.md).

> **VERIFY IN CODE before building.** Paths are from `d4910dcc`. Migrations are
> applied before the code that reads them, then `NOTIFY pgrst, 'reload schema';`.

---

## 1 · What exists, 2026-12-02

- **Embeddings work.** `services/embeddings.py`: one pinned model,
  `openai/text-embedding-3-small` via OpenRouter, 768 dimensions. `career_stories`
  were embedded through 2026-12-01 (1,629 of 1,630).
- **pgvector is installed.** Vector columns exist on `career_stories`, `cv_points`,
  `playbook_chunks`, `user_memory`. `cv_points` has 3,368 rows and **0** embedded.
- **Jobs have no vector.** No column, no table.
- **Corpus:** 66,014 rows pass `listing_is_live` today. Average `job_description`
  2,708 characters, `job_summary` 162; 1,865 have no summary.
- The scraper's archive exporter (`job_unload_archive.py` mirrors it) names an
  `embedding` column that prod `jobs` does not have. Ask whether the scraper repo
  ever computed job vectors before building this.

## 2 · Decided in this draft

1. **A Myro-owned table, not a column on `jobs`.** `jobs` belongs to the scraper
   repo; this repo only reads it.
   `job_vectors(job_id text primary key references jobs on delete cascade,
   embedding vector(768), text_hash text, model text, embedded_at timestamptz)`,
   HNSW index with `vector_cosine_ops`. When the hourly unload removes a closed
   listing, its vector goes with it.
2. **The text embedded** (one function, `job_meaning_text(row)`): title · company
   · role family · main skills · side skills · stated years · summary · the first
   1,500 characters of the description. `text_hash` is over that string, so a
   listing re-embeds only when its text changes.
3. **Same model as everything else**, so a job and a person compare in one space.
   Changing the model or dimension means re-embedding the corpus.
4. **A corpus pass, not a backfill of anyone's data.** It finishes no user's work
   and starts none; it is an index of the jobs, like the skill-floor pass
   (`skill_floor_pipeline.py`, claim first, lease, retry), which is the pattern to
   copy.

## 3 · Chunks

| # | What | Done when |
|---|---|---|
| **V1** | Migration: `job_vectors` + HNSW index. | Applied, schema reloaded, `/health/ready` green |
| **V2** | `job_meaning_text` + `text_hash`, unit-tested on real rows (no summary, huge description, no skills). | Tests green |
| **V2b** | Measure before spending: live jobs new or changed per day, tokens per text. | Numbers written into §5 |
| **V3** | Sweep on the worker after each publish (the scraper finishes 02:58–04:37 UTC): claim live jobs with no vector or a changed hash, embed in batches of 100 (`_MAX_BATCH`), write. First run covers the live corpus. | Every live job has a vector by the next publish; a dead-man check alerts if a day passes with none written |
| **V4** | Read helper: `nearest_jobs(vector, families, countries, year_span, limit)` in SQL, same live, country and level rules as `live_jobs_for_families`. | Returns in budget on the largest family (`/read-path-perf` before it ships) |

## 4 · Cost (estimate, verify the price on OpenRouter)

About 500 tokens per job × 66,014 ≈ 33M tokens. At $0.02 per million that is
**about $0.70 for the whole live corpus once**, then cents a day for new listings.

## 5 · Open questions for Shivam

- **Q1 · Billing.** `llm_spender` keeps corpus passes off OpenRouter, and the
  embedding model is only on OpenRouter. Recommended: a second named exception
  beside the Mentor playbook's vectors, scoped to this sweep.
- **Q2 · Which repo runs it.** Recommended: this repo's worker, after publish.
  The scraper repo is the alternative if it already has job vectors (see §1).
