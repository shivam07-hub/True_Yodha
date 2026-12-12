# Title scan: every live title is read, the way career-ops reads them

**Architecture spec #75. Written 2026-12-12 by Claude from production reads, for
Gemini to build.** Shivam, 2026-12-12: *"the top 1000 should not be read in
isolation … 9,897 jobs should be read. Those job titles should be read. From
that, the best jobs should be retrieved, and the infinite scroll can be derived
from this … That's what career ops is doing."*

> **VERIFY IN CODE before building.** Paths are from `8d3657b8`. Read first:
> [CLAUDE.md](../CLAUDE.md), [ADR-0024](../docs/adr/0024-one-career-ops-evaluation.md),
> [ADR-0027](../docs/adr/0027-list-reading.md) (amended 2026-12-11),
> [#72 meaning order](ARCHITECTURE_MEANING_ORDER.md), BACKLOG #74.

---

## 1 · What career-ops does (read from its source, commit `9b17fa8`)

`modes/scan.md` and `templates/portals.example.yml`:

1. **Every listing is collected.** Each tracked company's careers page
   (Playwright), the Greenhouse API, and `site:` searches. Nothing is cut by a
   count.
2. **Every title is filtered** by the user's `title_filter`: at least one
   `positive` phrase in the title, no `negative` phrase, case-insensitive
   substring. `seniority_boost` phrases order the survivors and admit nothing.
   The user writes the three lists.
3. Survivors are deduplicated against the scan history, the tracker and the
   pipeline.
4. **Every survivor is evaluated in full** (`modes/oferta.md`).

## 2 · What Myro does today

`matching/pile.py` → `JobsRepository.get_candidate_job_ids_for_roles` →
`live_list.pile_page` → `public.live_pile` over `public.job_search_index`:

1. The words are `targeting.keywords`: the direction's titles plus **every
   saved job's title, verbatim**.
2. Titles become stems (`title_words`). A job enters if its role family is one
   of the person's, or its title carries a stem found in 5% or fewer of live
   titles. Each matched stem weighs −ln(share): **the rarer, the heavier**.
3. Country and stated years filter; one copy per company, title and place.
4. Ordered by weight and **cut at 1,000**.
5. The drain (`feed_warm`) judges in that order until 15 pass (ADR-0027).

## 3 · Measured 2026-12-12 on one real direction

A senior GTM and sales direction: 7 families, 9 titles, India; 17 words, 8 of
them saved-job titles.

| | Today: `live_pile` | career-ops gate over every title | Gate, then meaning order |
|---|---|---|---|
| Titles read | 16,065 candidates, 9,897 after copies, **1,000 read** | **57,598** live India titles, 12,071 pass | the same 12,071 |
| What leads | Employer-code titles: Deloitte "USI-EH27-…", EY "Tech Consulting - FS - CNS - TC …"; 121 of 1,015 in the families; 133 engineer and 44 Python titles | Presales consultants, strategic account managers, GTM strategy, technical account managers, strategic partnerships | Cloud and AI sales specialists, an India GTM strategy role, Pre-Sales (Data, Analytics & AI), an AWS engagement manager, field product marketing |
| A cloud territory-manager role | never admitted (no family, no rare stem) | 3,659th | **15th** |
| A partner-manager role for system integrators | 4,835th | **89th** | 1,944th |
| A sales role with a placeholder description, no vector | 9,556th | 12,048th | 11,067th |

By meaning alone (`match_jobs_semantic`, the person's titles and goal embedded
with the scraper's model), **89 of the top 100 never reach today's pile.**

**The two orders fail on different jobs, so they are fused.** Reciprocal-rank
fusion of the title rank (hits, then a seniority word) and the meaning rank
(`1/(60 + title rank) + 1/(60 + meaning rank)`) over the same 12,094 titles:

| | Title rank | Meaning rank | **Fused** |
|---|---|---|---|
| The cloud territory-manager role | 260 | 15 | **40** |
| The partner-manager role for system integrators | 15 | 1,951 | **125** |

Fused top 25: India GTM strategy, GTM and sales strategy, new-business BDMs,
technical account managers (one "Enterprise AI and Data"), strategic partner
managers, cloud sales consultants, Pre-Sales (Data, Analytics & AI). Two misses:
one employer-code title (20th) and **the person's own current employer** (21st).

Why the partner-manager role sits deep on meaning: its stored description is a
975-character summary about ads, business messaging and commerce (the posting's
qualifications, which name system integrators, are not stored), and the local
model reads a job's domain before its function. Six separate meaning vectors,
one per facet of the direction (GTM and sales, pre-sales, strategy, technical
account management, product marketing, partnerships), each left it outside its
top 300. Titles carry function; meaning carries domain; neither alone is enough.

Why today fails, worst first:

1. **Rarity rewards noise.** One saved title, "USI-EH27-Knowledge Services-KX
   Document-Content Publishing- Analyst- Hyderabad/ Bengaluru", adds `usi`,
   `knowle`, `docume`, `publis`, `hydera`, `bengal`: rare stems, so heavy. The
   phrases that define the direction are built from common stems (`manager` is
   in 24.6% of titles, `sales` in 11.4%) and weigh almost nothing.
2. **The cut at 1,000 is taken on that weight.** The weight at rank 1,000 was
   12.03; the partner-manager role scored 6.36.
3. **No negatives.** Engineer and Python titles spend judgments the list hides.
4. **The family door is shut for a fifth of the corpus.** `role_family` is null
   on 14,045 of 64,990 live jobs (21.6%); on Workday, 8,077 of 13,758 (59%).
5. **Vectors are missing where families are.** 48,910 live jobs (75%) have one;
   Workday 4,511 of 13,758 (33%); a placeholder description has none. In the
   gate above, 2,865 of 12,071 had no vector.

## 4 · Decisions

**Shivam, 2026-12-12:**

1. Every live title in the person's country and years is read. No count cuts
   the pile before the title filter.
2. The best titles lead, and the list scrolls: judging follows the order, 15 at
   a time, as far as the person scrolls.

**Signed off by Shivam, 2026-12-13:**

3. **YES.** The filter is career-ops' `title_filter` per direction: `positive`,
   `negative`, `seniority_boost` phrases. One judge call writes it when the
   direction is set or changes; the person sees it and can edit it as chips on
   the direction.
4. **YES.** Saved-job titles stop being search words. They may inform the call in 3
   as examples (ignoring employer codes, cities, and outliers).
5. **YES.** Order: reciprocal-rank fusion of the title rank and the meaning rank,
   k = 60 (section 3); a job with no vector takes its title rank alone. Ties: a
   real description, then freshness. The replay in T3 may tune k or the weights;
   nothing else may change the rule.
6. **YES.** Followed companies stay first (#72 M0). The judge, the 3.5 bar and one
   evaluation per (person, job) are unchanged (ADR-0024). True infinite scroll
   replaces Read more, auto-triggering the next 15 and pausing cleanly at 0 coins.
7. **NO (decided 2026-12-13).** Do **not** auto-exclude the person's current
   employer by default — show their current employer's roles by default, and let
   them manually add it as an exclude chip if they want.
8. **YES.** A multi-word phrase outweighs a single word: "partner manager" says
   more than "manager". The filter stores phrases; the scan counts hits per phrase.

## 5 · Build, in order

One commit each, the six gates green, every migration applied before the code
that reads it (CLAUDE.md). Never backfill: a direction gets its filter on the
person's next visit (`forward_pass.PASSES`).

| | What | Done when |
|---|---|---|
| **T0** | Stopgap. `targeting.keywords` keeps only the direction's titles; saved titles leave the pile's words. **Built 2026-12-13** (`targeting.keywords(profile)` pure; unreachable `get_saved_job_titles` deleted). | Measured 2026-12-12/13 on the same direction: top-25 on-direction roles 1 → 16, top-100 employer-code titles 42 → 15, top-1,000 engineer/python 105 → 53, `live_pile` 812 ms → 333 ms (4 employer-code titles remain at #8–#11 from `live_pile`'s stem-sum weight — cleared in T2); tests in `test_pile_reads_titles.py` and `test_followed_pile.py` |
| **T1** | The title filter per direction (decisions 3, 4, 7=NO, 8): `public.direction_title_filters` keyed by `(user_id, coalesce(track_id, 0))` (migration `20261213100000`, applied 2026-12-13), `matching/title_filter.py` one-call judge drafter + `forward_pass.ensure_title_filter`, editable chips in Settings + Market Filters (`GET/PUT /users/me/title-filter`, `POST /users/me/title-filter/redraft`). **Built 2026-12-13.** | 11 backend tests (`test_title_filter.py`) + 4 frontend tests (`title-filter.test.ts`); cost per direction change: ~450 in + ~220 out tokens (~670 total) = \$0 on free judgment tiers, ~\$0.0002 (~₹0.017) on paid fallback |
| **T2** | `public.title_scan(...)` over `job_search_index` (`title_lower` + partial `pg_trgm` GIN index, migration `20261213110000`, applied 2026-12-13): every live title, positive/negative/boost phrases via `LIKE ANY` + `strpos`, country, years, one-copy dedup, `listing_is_live`, `service_role`-only; `pile.scan_titles` + `pile.scan_for_profile` seam. **Built 2026-12-13.** | Measured warm on Micro over 57,598 live India titles: **380 ms** (0 disk reads), 446 unique passing roles, **0** employer-code titles in top 25, territory manager admitted (#223 on title rank alone); worker-only (`service_role`), `published_list.assemble` untouched (`test_title_scan.py`) |
| **T3** | The order (decision 5), proven by replay before anyone sees it (#69): migration `20261213120000_meaning_rank_candidates.sql` applied 2026-12-13 (`meaning_rank_candidates` + `meaning_rank_from_anchors` over `private.job_embeddings`), pure RRF (`matching/pile_order.py`), swappable `MeaningAdapter` (`AnchorCentroidAdapter` + `NomicQueryAdapter`, `matching/meaning_adapter.py`), two-layer `TitleFilter` schema (`positive_phrases` + `positive_stems` + substring collision guard), permanent replay harness (`scripts/pile_order_replay.py`). **Built 2026-12-13.** | **PASS on 15 anonymized real directions (current verdicts, 2026-12-12):** `fused` (`k=100`, `1.0:1.5`, unvectorized on title rank alone) **P@15 55.6% · P@50 54.3% · Recall@100 18.1%** beats `live_pile` (49.8% · 49.2% · 13.7%), `title_only` (55.2% · 54.3% · 11.7%), and `meaning_only` (54.8% · 54.3% · 17.0%); median latency `title_scan` 614 ms, `meaning_rank_from_anchors` 772 ms (`test_pile_order.py`, `test_title_filter.py`) |
| **T4** | The scroll & cached deep Pile: migration `20261213130000_cached_user_piles.sql` applied 2026-12-13 (`public.user_piles`, RLS); `pile.build` / `load_cached` / `page` / `summary` / `invalidate` / `ensure_for_worker`; `published_list.assemble` reads ONLY the cached Pile (0 scans on HTTP read); `feed_warm` + Match Run (`jobs_workflow` + `candidate_pool`) share the same fused Pile; frontend true infinite scroll (`PileScrollFoot` via `IntersectionObserver`, clean 0-coin pause, honest end-of-pile count; `ReadMoreJobs` deleted). **Built 2026-12-13.** | `user_piles_pkey` lookup measured **0.74 ms** on Micro (vs 333–812 ms `live_pile` on `/jobs/feed`); 4 backend tests (`test_cached_pile.py`) + 4 frontend tests (`market-pile-scroll.test.tsx`); closed when one real person scrolls past 15 and new judged cards arrive |
| **T5** | Retire `live_pile`'s rarity weight and stem recall, the two pass-throughs (`JobsRepository.get_candidate_job_ids_for_roles`, `live_list.pile_page`), `targeting.keywords`, and `pile.read`. **Built 2026-12-13.** Reversible SQL drop `database/migrations/20261213140000_retire_live_pile.sql` ready for Shivam post-deploy (`DROP FUNCTION` gated per CLAUDE.md). | 0 callers left in `backend/app/` and `backend/scripts/` (verified by `git grep`); all unit test suites migrated to `public.user_piles` / `public.title_scan` |
| **T6** | Scraper repo (Shivam): why Workday listings carry no family (59%) and few vectors (33%). The title scan no longer needs the family to admit a job; order still needs the vector. | Workday null share and vector share measured again |

Reach: every pile read by the 241 real directions (BACKLOG #74, 2026-12-10).

## 6 · Architecture: one deep Pile module

"Which jobs reach the judge, in what order" is spread today across
`targeting.keywords` (the words), `matching/pile.py` (followed companies, then
the rest), `JobsRepository.get_candidate_job_ids_for_roles` and
`live_list.pile_page` (two pass-throughs: delete either and nothing moves),
`public.live_pile` (recall, weight, copies, the cut), `job_search_index` (hourly
stems), `feed_warm` (stale first, then the pile), `published_list` (counts, Read
more) and `matching/candidate_pool.py` (the Match Run's own pool: skill overlap
plus the pile, then its own triage of 150 → 15). Two definitions of who reaches
the judge, and the order lives inside SQL weights that nothing can replay: the
last replay script was deleted on 2026-12-11.

Deepening opportunities, in CONTEXT.md's words:

1. **One Pile module.** The title filter, the scan, the fusion, followed
   companies first, copies, exclusions and the cursor behind one small
   interface. The drain, the list, the Return door and the Match Run read it;
   the two pass-throughs go. Locality: a change to the order is one edit. The
   test surface: a fixture corpus in, an ordered list out.
2. **The Title Filter** (CONTEXT term to add): the Targeting Brief in, the
   phrases out, as a pure module; one judge call writes it, the person edits it.
3. **The order is replayable.** Fusion is a pure function of two ranks; a
   replay harness over stored verdicts (T3) is its test, and the gate any later
   change to the order must pass.
4. **Meaning behind a seam with two adapters:** the laptop's model today, a
   stronger hosted model or fuller job documents later, swapped without
   touching the Pile; the replay decides.
5. **The Match Run's pool joins the Pile.** One definition of who reaches the
   judge; its overlap union and own triage are measured against the Pile by
   the same replay before either is kept.

**Interface agreed with Shivam on 2026-12-13** and recorded in `CONTEXT.md`
(§Pile, §Title Filter): `build` (worker-only full scan + fusion + cache),
`page(cursor, size)` (cached read), `summary` (counts + end-of-pile status), and
`invalidate` (on direction/filter/CV/follows change); cursor holds
`(pile_id, offset)`; meaning sits behind a swappable adapter.

## 7 · Out of scope

The judge's prompt and bar (ADR-0024), pricing, the one-home page (#73).
