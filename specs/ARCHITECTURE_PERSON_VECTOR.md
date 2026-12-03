# Meaning order, part 3: one meaning vector per person per search, made on the laptop

**Architecture spec #71. Written 2026-12-02, rewritten 2026-12-03 after Shivam
chose the laptop for both vectors.** One of four: [#69 proof](ARCHITECTURE_MEANING_TEST.md)
· [#70 job vectors](ARCHITECTURE_JOB_VECTORS.md) · **#71 person vector** ·
[#72 meaning order live](ARCHITECTURE_MEANING_ORDER.md).

> **VERIFY IN CODE before building.** Paths are from `d4910dcc` (this repo) and
> `myro-job-scraper` as of 2026-12-03. P2 changes the scraper repo.

---

## 1 · What exists

- **The judge reads one rendering of the person:**
  `llm_ranker.candidate_brief(profile, cv_markdown)`: target roles, preferred
  locations, career goal, won't-take lines, remembered facts, the CV (first 4,000
  characters).
- **A key that moves when that brief changes:**
  `onboarding_service.eval_context_key(profile)` (Verdict Currency).
- **More than one search per person:** `user_job_matches.track_id`.
- **Job vectors and the query side are the scraper's** (#70): `nomic-embed-text-v1.5`
  on LM Studio, query texts through `build_job_query_text`, which its docstring
  already names "a Myro candidate/search description".

## 2 · Decided

1. **Embed what the judge reads:** `candidate_brief` for that search, through
   `build_job_query_text` (Claude, technical, 2026-12-03).
2. **Made on the laptop, same model as the jobs** (Shivam, 2026-12-03). Railway
   never embeds.
3. **A queue, the same shape as the job lane.** `private.person_embeddings(user_id,
   track_id, brief_text, brief_hash, embedding halfvec(768), model, version,
   status, claim_token, attempts, queued_at, embedded_at, last_error)`, primary key
   `(user_id, track_id)`. The backend writes `brief_text` + `brief_hash` and status
   `pending`; the laptop worker claims, embeds, applies.
4. **Forward pass.** A row is queued the first time a person's pile is read after
   this ships, and again when the brief hash moves. Nobody away is queued.
5. **Until the vector lands, newest-first.** A person with no current vector is
   read in today's order. The #69 trial counts a person in the meaning arm only
   from their first read with a current vector.
6. **The CV text in `brief_text` stays in the `private` schema** and is read only
   by the service key on the laptop; it never leaves Supabase and the laptop.

## 3 · Chunks

| # | What | Repo | Done when |
|---|---|---|---|
| **P1** | Migration: `private.person_embeddings` + claim/apply functions modelled on `claim_job_embeddings` / `apply_job_embeddings`. | this | Applied, schema reloaded |
| **P2** | The laptop worker also drains `person_embeddings` (query prefix), before jobs so a new person waits least. | scraper | A queued brief is embedded on the next run |
| **P3** | `person_vector.current(repo, user_id, track_id)`: returns the vector if `brief_hash` matches, else queues the brief and returns none. Called at the top of every pile reader. | this | Unit tests: same brief = no new row; changed brief = one queued row; none = newest-first |
