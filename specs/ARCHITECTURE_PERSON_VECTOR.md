# Meaning order, part 3: one meaning vector per person per search

**Architecture spec #71. DRAFT 2026-12-02, written by Claude from a code walk.**
One of four: [#69 test](ARCHITECTURE_MEANING_TEST.md) · [#70 job vectors](ARCHITECTURE_JOB_VECTORS.md)
· **#71 person vector** · [#72 meaning order live](ARCHITECTURE_MEANING_ORDER.md).

> **VERIFY IN CODE before building.** Paths are from `d4910dcc`.

---

## 1 · What exists

- **The judge already reads one rendering of the person:**
  `llm_ranker.candidate_brief(profile, cv_markdown)`: target roles, preferred
  locations, career goal, won't-take lines, remembered facts, the CV (first 4,000
  characters). ADR-0027 made it the one brief every career-ops step sees.
- **A key that changes when that brief changes:**
  `onboarding_service.eval_context_key(profile)`, stored on each verdict as
  `user_job_matches.eval_context_hash` (Verdict Currency).
- **More than one search per person:** `user_job_matches.track_id`
  (`routers/job_tracks.py`).

## 2 · Decided in this draft

1. **Embed what the judge reads.** The person vector is the embedding of
   `candidate_brief` for that search. The order and the judge then rank against
   the same person, never two different ones.
2. **One vector per (person, search).** `person_vectors(user_id uuid, track_id
   bigint, embedding vector(768), brief_hash text, embedded_at timestamptz,
   primary key (user_id, track_id))`.
3. **Fresh by key, never by schedule.** The vector is rebuilt when the brief's
   hash moves (CV saved, target changed, a won't-take line added). Same model as
   #70.
4. **Forward pass, no backfill.** A vector is made the first time the person's
   pile is read after this ships (the drain, Read more, Myro Search). Nobody who
   is away is embedded. Its cost is part of the action that started the read
   (#68 §2.2), so no separate price.

## 3 · Chunks

| # | What | Done when |
|---|---|---|
| **P1** | Migration: `person_vectors`. | Applied, schema reloaded |
| **P2** | `person_vector.current(repo, user_id, track_id)`: returns the stored vector if `brief_hash` matches, else embeds the brief and stores it. Claim first so two reads never embed twice. | Unit tests: same brief = no call; changed brief = one call |
| **P3** | Called at the top of every pile reader (`feed_warm`, Read more, Match Run), only once #72 switches on. Before that it is called only by the #69 replay. | Replay uses it |

## 4 · Open question for Shivam

- **Q1 · Is the whole brief the right text?** The brief carries locations and
  won't-take lines, which the SQL already enforces. Recommended: embed it whole
  first (it is what the judge reads), and let the #69 replay try the CV-plus-roles
  variant as a second row in its table.
