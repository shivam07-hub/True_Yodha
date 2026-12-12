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

**Proposed by Claude, for Shivam's sign-off before T1:**

3. The filter is career-ops' `title_filter` per direction: `positive`,
   `negative`, `seniority_boost` phrases. One judge call writes it when the
   direction is set or changes; the person sees it and can edit it as chips on
   the direction.
4. Saved-job titles stop being search words. They may inform the call in 3.
5. Order: title hits first, then meaning distance, then a real description,
   then freshness. The replay in T3 may replace this rule; nothing else may.
6. Followed companies stay first (#72 M0). The judge, the 3.5 bar and one
   evaluation per (person, job) are unchanged (ADR-0024).

## 5 · Build, in order

One commit each, the six gates green, every migration applied before the code
that reads it (CLAUDE.md). Never backfill: a direction gets its filter on the
person's next visit (`forward_pass.PASSES`).

| | What | Done when |
|---|---|---|
| **T0** | Stopgap. `targeting.keywords` keeps only the direction's titles; saved titles leave the pile's words. | The measured direction's top 25 holds no employer-code title; test in `test_followed_pile.py` or a new pile test |
| **T1** | The title filter per direction (decision 3): stored with the direction (check `user_job_matches.track_id` for more than one search per person), written by one judge call, edited as chips. A forward pass writes it for a returning direction that has none. | One test per rule; cost stated per direction change |
| **T2** | `public.title_scan(...)` over `job_search_index`: every live title, the positive and negative phrases, the same country, years, copy and `listing_is_live` rules as `live_pile`; returns every passing id with its hit count. Measured: 23 phrases by `LIKE` took 10.2 s over 55,034 titles; one combined pattern 1.2 s. Add a lowercased title column with a `pg_trgm` index if the drain needs it faster. | Runs in the drain, never on a read path; `/read-path-perf` before touching `published_list.assemble` |
| **T3** | The order (decision 5), proven by replay before anyone sees it (#69): stored verdicts of real directions; the share of the first 15 and first 50 judged that clear 3.5, and how many known 3.5+ jobs sit in the first 100. | Beats `live_pile` on 10 or more real directions |
| **T4** | The scroll. The ordered pile is cached per (person, eval context); the list reads the cache; scrolling past the judged cards asks the drain for the next 15; the pile's end is shown. Read more goes. | One real person scrolls past 15 and new judged cards arrive |
| **T5** | Retire `live_pile`'s rarity weight and stem recall, and the saved-title words, once T2–T4 hold. Delete on the way past. | No caller left; grep shows none |
| **T6** | Scraper repo (Shivam): why Workday listings carry no family (59%) and few vectors (33%). The title scan no longer needs the family to admit a job; order still needs the vector. | Workday null share and vector share measured again |

Reach: every pile read by the 241 real directions (BACKLOG #74, 2026-12-10).

## 6 · Out of scope

The judge's prompt and bar (ADR-0024), pricing, the one-home page (#73).
