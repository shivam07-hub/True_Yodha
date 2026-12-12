# MYRO — Open Work

> Open work only, in the order of the loop map (Shivam, 2026-09-30). Every item
> names the loop step it fixes; anything that fixes none is parked in
> [ARCHIVE.md](ARCHIVE.md) with one line saying why. **Myrology is exempt** — a
> second product line. VERIFY IN CODE before building: entries rot.
> Cockpit: [CLAUDE.md](CLAUDE.md) · the grill that set this order: ARCHIVE, 2026-10-02.
> Pruned 2026-10-19 (ARCHIVE, same date). The text before the prune:
> `git show 48427fbb:BACKLOG.md`.

---

## THE ORDER

Broken steps first, nearest the north star (qualified applications sent) first.

| # | Step | Item | Spec · owner | Next |
|---|---|---|---|---|
| 2 | Apply | click → "Did you submit?" → application, measured | `core_loop_events` + `job_apply_intents` | read 11-02: 6 asked, 2 answered, 0 Yes; too few to redesign from |
| 2 | Apply | **Myro Supported: the first startup openings.** Startups that are hiring post on Myro, each from its own recruiter account; the intern brings them in; the application lives on Myro | 2 · APPLY → Myro Supported · intern (Shivam clears each post) | 0 posts ever (2026-12-12), so the seeker side has never been walked. Steps: INTERN, task 2 |
| 5 · 3 · 4 | Tailor · Repeat · Front door | **#62** retention: free first tailor (R1–R2), reason + Apply on the card (R3–R4), digest to new signups (R5), measure the upload drop (R6) | [ARCHITECTURE_RETENTION.md](specs/ARCHITECTURE_RETENTION.md) · Claude (Cursor until 2026-11-23) | R0–R5 built, R6 steps 1–2. R0–R6 on `main`. R0 (`22b9eea1`, 11-17, built by Claude while Cursor was down) stops the page writing a job's CV on open, so "tailored" is true from its day on `main`; walked: untouched page writes nothing, one edit writes one row. R2 walked on R0: an empty deck hands over to Tailor with Mentor. Mentor now starts a paid weave only after a press on a button that showed the price (Shivam, 11-17); its start and interview buttons are pinned in view. Open: R4's hosted card lead button; the R6 walk and its read on 2026-11-23. R5 live send waits on #59 S4 preview |
| 3 | Repeat | **#59** golden-list digest · the next hunt after a listing closes | [ARCHITECTURE_GOLDEN_DIGEST.md](specs/ARCHITECTURE_GOLDEN_DIGEST.md) | Built; `0aafb324` on `main`. **BLOCKED on Shivam**: preview → approve |
| 4 | Front door | **#57** "Which job do you want?" after upload | [ARCHITECTURE_FRONT_DOOR.md](specs/ARCHITECTURE_FRONT_DOOR.md) · Claude | On `main` 2026-10-17 · link paste fixed `2cc7b264`; 5 clicks to Download `8c372968`; links read from the corpus `515fd697` · phone run owed (intern, task 4) |
| 5 | Tailor + download | **#58** CV Tier A | [ARCHITECTURE_CV_TIER_A.md](specs/ARCHITECTURE_CV_TIER_A.md) · Claude | S1–S4 on `main` · S5 closed 2026-11-04 (`4b9be63d`, on `main`) · open: the two match numbers |
| 1 | Find the job | **#60** a tag must be able to say why it exists | [ARCHITECTURE_SKILL_EVIDENCE.md](specs/ARCHITECTURE_SKILL_EVIDENCE.md) · Claude | S0–S4, S4b and K on `main` 12-05, forward only. One reader per question (Posting Sections, Skill Gate `judge`, Role Function); Career Band from the role function (agrees with the scraper on 90.5% of live jobs, was 58%); every job-fact disagreement is a daily `disagreement:*` Notice. Audit vs pre-#60, 66,351 live jobs: PASS, anchors lose ≤0.17% to the rules, known-bad 91–100% gone. Open: Design & Creative and Policy & Social Impact rows (Shivam); SQL feed reads only the stored band (5,206 jobs); S5 belt; S6. Closed when a real user sees a newly tagged job |
| 1 | Find the job | **#75** title scan: every live title read by a per-direction title filter (career-ops `title_filter`), best titles first, the list scrolls | [TITLE_SCAN](specs/ARCHITECTURE_TITLE_SCAN.md) #75 · Gemini built T0–T5 (2026-12-13); T6 + DROP migration Shivam | Spec 2026-12-12 from prod reads: today's `live_pile` reads 1,000 of 9,897 candidates by a rarity weight that saved-job codes and city names win; the career-ops gate over all 57,598 live India titles passes 12,071 and leads with on-direction titles; 89 of meaning's top 100 never reach today's pile. Fusing title rank and meaning rank (`899b4e38`) puts a cloud territory role 40th and an SI partner-manager role 125th (today: not admitted / 4,835th). **Signed off 2026-12-13** (Shivam): decisions 3, 4, 5, 6, 8 = YES; **decision 7 = NO** (show current employer by default); Pile interface + T3 replay harness approved. **T0 (`7a9e5043`) + T1 (`6bb41ef6`) + T2 (`5d810eb4`) + T3 (`0eab63c9`, replay PASS on 15 real directions: `fused` P@15 55.6% / P@50 54.3% / R@100 18.1% beats `live_pile`, `title_only`, `meaning_only`) + T4 (`e6ee6d13`, `user_piles_pkey` 0.74 ms, true infinite scroll, `ReadMoreJobs` deleted) + T5 built 2026-12-13.** **T5 built 2026-12-13:** retired `live_list.pile_page`, `JobsRepository.get_candidate_job_ids_for_roles`, `targeting.keywords`, and `pile.read` (0 callers left by grep); migrated all unit tests (`test_stated_level`, `test_feed_warm`, `test_published_list`, `test_followed_pile`, `test_candidate_pool`, `test_job_feed_router`, `test_live_list_level`, `test_pile_reads_titles`, `test_judgment_meter`, `test_job_skills_read_model`, `test_workflow_seams`); reversible `database/migrations/20261213140000_retire_live_pile.sql` committed for Shivam to apply post-deploy (`DROP FUNCTION` gated per CLAUDE.md). Reach: 270 real directions (2026-12-12). **Open:** (1) Shivam applies `20261213140000_retire_live_pile.sql` + `NOTIFY pgrst`; (2) T6 in scraper repo (Shivam: Workday 59% null family / 33% vector share); (3) close when one real person scrolls past 15 on `/market` and new judged cards land. Supersedes the 2026-12-01 "big-company listings never reach matches" card |
| 1 | Find the job | **#69–#72** meaning order: read each person's pile closest-in-meaning first, followed companies first and read even on a full list, then close neighbours from other families; proven forward, half and half for two weeks | [MEANING_TEST](specs/ARCHITECTURE_MEANING_TEST.md) #69 · [JOB_VECTORS](specs/ARCHITECTURE_JOB_VECTORS.md) #70 · [PERSON_VECTOR](specs/ARCHITECTURE_PERSON_VECTOR.md) #71 · [MEANING_ORDER](specs/ARCHITECTURE_MEANING_ORDER.md) #72 · Claude | Decided in the 2026-12-03 grill. Today's pile is the 1,000 freshest in the families (2,587 live for one real four-family target; 1,587 never read; 14.6% of judged jobs pass). Job vectors already exist from the scraper (`private.job_embeddings`, LM Studio `nomic-embed-text-v1.5`, 75% of live jobs, none since 11-30); person vectors also on the laptop (cost, Shivam). **#72 M0 built 12-03:** the pile is read through one seam (`matching/pile.py`) by the drain and the list; up to 10 newest jobs per followed company, inside families/country/level, lead it and are read even on a full list (migrations `20261203120000`, `20261203121000`, applied; the plain call returns the same rows, checked by hash); cards say "You follow". Reach: 45 real people follow a company. #71 P2 changes the scraper repo |
| 1 · 5 | Find · Tailor | **#73** one home: Jobs and Collections as one page, "you" rail left, market rail right, Picked for you · Saved · Tailored · Applied ribbon, open feed, Companies you follow filter, one card | [ARCHITECTURE_ONE_HOME.md](specs/ARCHITECTURE_ONE_HOME.md) · Claude | Decided 2026-12-03 from three mockups and a grill. `/market` is the page. Logos saved by the scraper (scraper-repo change). The light dawn field goes product-wide (ANTI_SLOP 31 amended in H4); the dark starfield stays. **H0 done 12-04:** 84 is the judge and right; "0 of 8" comes from wrong job tags, fixed forward in #60. **H1 on `main` 12-04:** three columns, ribbon, desktop `/collections` forwards to its tab, nav Jobs · CV · Preparation, NEXT pill and top-bar score gone. The phone keeps Collections until H5. **H2 on `main` 12-05:** one card on all four tabs, main button by stage, Desk under Reach. **H3 on `main` 12-05:** one search box + Add a job, new-roles line, filters row with Companies you follow (rail tap applies it). **H4a on `main` 12-07:** one verdict per card, picks without flagged or repeat companies, plain skill names, amber for warnings only, grey logos, no card shadows, honest demand bars. **H4b on `main` 12-07:** One Home one font + sentence case (drift counters at 0, rest ratcheted), light dawn field gone product-wide (ANTI_SLOP 31 removed). **H5 on `main` 12-09:** the phone is One Home too (strip, same card, rail below, nav Jobs · CV · Preparation); swipe and phone Collections retired. Owed: real-phone walk (intern, task 4). H4c has its own row below |
| 1 | Find the job | **#74** a saved role family no live job carries: every pile reads nothing for it and `/market` says 0/0 after a Search. F1 drops it from the scope on the person's next visit, so the gate asks for the role; F2 lets the role picker find a family from the title a person types ("program manager" finds only Industrial Engineering today, while most live program manager roles sit under Project Management) | CONTEXT → Targeting Brief · Claude | F1 on `main`: `forward_pass.retire_dead_families`, no run owed, stamp carried. Reach 2026-12-10: 3 of 241 real directions hold a dead family, 1 with no live family left. Closed when one of them visits (`metric forward_pass.dead_families_retired`). F2 on `main` 2026-12-10: the search reads `role_family_titles` (26,542 live titles, kept by the label refresh); "program manager" now offers Project Management first, "hr" Human Resources, 3–26 ms a search. Closed when a real pick follows a title search. **Title intake** 2026-12-10: the pile reads the person's words (role titles + saved jobs' titles, `targeting.keywords`) against every live title through `public.live_pile` on the hourly scan index; rare-word titles enter from any family and lead the page; placeholder descriptions (15,075 live) were left out of the pile that day, which hid them (corrected 2026-12-11, below). Two-family pile 2.8 s → 0.1–0.4 s warm. Reach: every pile read by the 241 real directions. `live_jobs_for_families` dropped 2026-12-10 after the deploy. **Title-only judging** 2026-12-11: a job with no real description (<300 chars) is judged on its title, company, place and level (`llm_ranker.TITLE_ONLY_JD`), in the job message so no stored verdict goes out of date; its card, its pick and its Saved row say "Title only" (`listing_description.has_description`, one rule for every surface and the SQL). Why: the full rubric passed 5.9% of them vs 15.3% with text while people saved them 2.4x as often; Kotak's Oracle records carry no description at all. **2026-12-11:** placeholder jobs back in the pile (a finance pile holds 250 of 1,000); each role read once (30,968 of 64,990 live jobs were copies) and one card per company, title and city on the list; 1,464 placeholder verdicts marked stale, each re-judged on its title on the person's next visit, on the list or not (the Return door and the drain read `verdict_currency.READ_WITHOUT_TEXT_MARK`; never for the absent); a `jobs` trigger marks a job's verdicts stale when its description lands. Pile 95–232 ms warm. A direction with titles and no family is read by its words (28 people). **List of 15** 2026-12-11 (`LIST_FULL` 40 → 15, ADR-0027 amended): the drain stops judging at 15 good jobs; Read more adds 15. **Cleanup 2026-12-11:** the Stage B decoy is gone (the heartbeat and `count_missing_floor` no longer call the no-description set a backlog Stage B will clear; it never could), Match Run's pile reads the person's words (the "title_filter" label was a family read), and the unreachable code went: `feed_warm.direction_first`, `WARM_SHORTLIST_SIZE`, the feed ranker's reorder branch, `list_reading.triage_round` + `scripts/triage_replay.py`, `on_demand.stored_job_eval`, `paper_facts.requirement_strings`, `direction_fit.CORE_SKILLS`, `job_eligibility.seniority_is_eligible` |
| 1 | Find the job | **#73 H4c** skill demand for your target roles: the market rail shows what the person's target role families ask for, with employer counts, instead of the city's top skills | [ARCHITECTURE_ONE_HOME.md](specs/ARCHITECTURE_ONE_HOME.md) H4c · Claude | Not started; held 2026-12-09 (Shivam: "not now"). Backend first: `skill_demand_snapshot` keeps only each city's top 12, so it needs a role-family dimension and its own read path. Run `/read-path-perf` before building |
| 1 · 5 | Find · Tailor | **#73 above the fold and the internship pile**, two things reported 2026-12-09, **checked 2026-12-10**: (1) four bars sit above the first job card at 1536×730 and push it down; (2) 219 live internships are shown to every intern-level student | [ARCHITECTURE_ONE_HOME.md](specs/ARCHITECTURE_ONE_HOME.md) · intern (1), Claude (2) | **(1) Build it: Shivam, 2026-12-11; the intern's task.** Measured 12-11 on the QA account (`main` at `dcbd5b90`, `main article` top): first card at **441px of 730** at 1536×730, under six rows: tabs 47 · first-visit tip 70 · search + Add a job 62 · new-roles line + Run Myro Search 18 · Jobs/Internships/Filters/Hidden 32 · "N roles, chosen for you · Location" 26; **547px of 812** at 375×812. Done when the first card starts at ≤365px at 1536×730 with the tip showing and ≤406px at 375×812, every control above still reachable (nothing hidden behind a new click unless Shivam agrees), drift counters at 0. Plan the merged rows with Shivam before code (`components/market/market-jobs-column.tsx`, `components/market/market.css`); PR carries before/after numbers and screenshots at both sizes. **(2) Waits:** the Internships tab needs the person's skills and level in its read, a backend read path (`/read-path-perf` first). Reported by the intern; no chunk in the spec. Step 1: reproduce on the QA account (1536×730; count the internships a person at intern level is served) and write the numbers here, then Shivam picks whether either is built. (2) is a filtering question as much as a UI one: `/read-path-perf` before touching the feed read. **Checked 2026-12-10 on www.himyro.com, 1536×730.** (2) The Internships tab serves **60**, not 219 (`list_internships` caps at 60, newest first). Two accounts with different skills saw **the same list**: the read takes no skill or level, only the account's dismissed cards. The first card read 0/8 skills, under "Not read yet". The accounts' levels were not recorded. (1) **Seen.** Unscrolled, under the top menu, four rows come before the list: tabs, search + Add a job, the new-roles line, the filter chips. Then an account-dependent heading (Myro Agent Picks on one; count + location and "Only a few matches" on the other). The first card starts about 350px down, nearly half of 730 (estimated from a screenshot, not measured in the page), so its Tailor CV button sits at the bottom edge. Local QA is blocked: `truemirror.up.railway.app` answers "Application not found" |
| 6 | Pay | **#56** the ₹199 Apply Pack and the ₹599 pack, each with calls (ENG5); offered after the score (ENG6) | [ARCHITECTURE_PAYMENTS.md](specs/ARCHITECTURE_PAYMENTS.md) §10 · Claude | S1–S5 on `main` since 2026-11-25. 0 real payments ever (2026-11-26). S8 (a call on every check) and S9 (₹199 after the score, both CV surfaces) and S10 (the ₹599 pack: 500 coins, CV check, LinkedIn check, search call, filing; M5 applied) built 2026-11-27 on `main`; S11 the same day: the ₹999 Audit retired into ₹599 (0 orders ever). The two empty `ai_workflow_audit*` tables dropped 11-30 (Shivam's yes). **Shivam:** Railway `HUMAN_CHECK_REVIEWER_NAME` + `_EMAIL`; Razorpay events `payment.captured` + `payment.failed`; test keys on dev. Closed when one real buyer gets a check back |
| 6 | Pay | **#68** AI pricing: every action that runs AI on OpenRouter costs 50–100 coins (more for a named larger one), priced per press not per model call, from the day it ships, no backfill | [ARCHITECTURE_AI_PRICING.md](specs/ARCHITECTURE_AI_PRICING.md) · Claude | Decided 2026-12-03 (grill). Every job judged = 1 coin, silent; presses 50–100 with no price on the button; balance in the account menu + a coin history page; judging pauses at 0 and the ₹199 door shows; welcome 1,000 for new signups; Add a job stays free +20. 103,130 coins spent ever of 3,129,000 granted. **P0 built 2026-12-03:** every route that reaches AI is a row in `xp_policy.AI_PRICES`; `test_ai_prices.py` fails on an unpriced one. Six AI doors nothing called were deleted the same day (63 of 318 routes reach AI now). **P1 built 2026-12-03:** `xp_policy.price()` is the one place; weave 100, restructure/prep/analyse 50; welcome 1,000 live in the DB (`public.welcome_coins()`) for signups from 12-03. **P2, five of eight built 12-03:** Rewrite, project to a job, filing answers, Mentor (msg 1 then every 11th), persona refresh charge 50 per press, only when the AI produced the result. Left: career material + story answers (queued AI). **Job pass decided 2026-12-10 (ENG8):** all AI on one job, Mentor on it included, is one 100-coin charge at the first press that delivers, 30 presses then the next pass; gap plan + evidence step sit inside it, never charged. **J1 built 2026-12-10:** `services/press.py` settles every priced press; on a job it counts on the job's pass through one locked RPC (`settle_job_press`, table `job_passes`); 31st press opens the next; a write that fails after the opening press refunds it; a job charged before 12-10 opens its first pass free on its next press. Analyse stream deleted (no caller); signed-in Restructure deleted 12-11 (no caller). Buttons carry no price; pack copy reads 15 / 45 jobs. **P3 (`3f0518bf`), P4 (`1a783b18`, migration applied 12-12), and P5 (`b66aa4d0`) closed 2026-12-12 (ARCHIVE).** **Open: the #68 table under 6 · PAY below** (first real pass closes J1; Mentor on a job parked 12-12; career material parked 12-11). Also 12-03/04: packs 1,500 coins (₹199) and 4,500 (₹599) (ENG7); coin functions locked to service role, the dead welcome RPC dropped |
| 5 | Tailor + download | **Matches → saved a role**, the biggest live leak: last 30 days 27 people had matches, 6 saved one, 3 tailored, 0 applied (2026-11-26, real users) | no spec yet · Claude | **Read 2026-11-27.** Saving a role follows having jobs worth showing: 5 of 11 people with ≥5 such jobs saved one, 1 of 16 with fewer. 10 of 27 ended with **none**, 13 of those 16 set level intern/entry (students, partner SSO). Cause: the /market pile (`live_jobs_for_families`) never read level, so a 0-year student's pile was ~80% roles asking 5+ years that the judge read and the list hid. **Fixed on `main` 11-27** (migration `20261127120000`): the pile admits by the same year rule; intern/entry roles in a 0-year pile ~6× (35 → 201). Measure on the next 30-day cohort. The Direction save is not a leak (read 11-27, READ_PATH §39: prod 2.4–2.8 s, 9 reads, 0 timeouts in 60 days; the 28.6 s was a laptop with no Redis). **First screen read 11-27:** real people (30 d) waited a median 74 s for the first job worth showing, 8.6 min for the fifth; 12 of 36 ever saw five; 11% of judged jobs clear 3.5 and a round of 3 took ~19 s. Built on `main` 11-27: until 5 jobs clear, a round judges 6 as one wave (`FIRST_SCREEN_BATCH`), and every round logs `metric feed_warm.tick` (setup vs judge ms). Measure on the next week's saves (the QA account cannot: test accounts judge on Groq only, `llm_spender`, and hit its rate limits). **Fixed 11-27 (READ_PATH §40, migration `20261127140000`, live on the shared DB):** the Match Run each direction save starts had failed on its pool read since 11-02 (`candidate_jobs_for_user` 57014; 12 of 12 `initial_match` 11-27). Six real users' pools now complete, slowest page 1.6 s. The Notice closes when `test_candidate_pool_indexes_only.py` reaches `main`. **Still open:** the rows above the first card and the internship list, both in the #73 "above the fold" row. |
| 5 · 3 | Prep · Repeat | **#67** the Preparation room is the one upskilling home (PREP1): practice L1–L5 inside step 2, Gap Plan as step 1, all eleven Finlatics programmes in the rail, a target-role room before any job | Wireframe agreed 2026-11-26 · **spec written 2026-11-27** ([ARCHITECTURE_ONE_PREP.md](specs/ARCHITECTURE_ONE_PREP.md)) · Claude | Rooms reach 4 people today; saved jobs 89, a target role 250. Chunks P1–P7 in order: target-role room, practice in step 2, offers in the room, rail (asks + all eleven), saved rooms, Gap Plan in step 1, old pages retire. Q1 and Q2 answered 11-28 as recommended. **P1 built 11-28** (target-role room at `/preparations/role`, the default room with no job room; `room_opened` beacon). **P2 built 11-28**: practice runs in the step-2 row; a room's step 2 now counts levels proven in practice (it read CV levels only, so a pass never moved a rung). **P3 built 11-28**: the ₹199/₹599 card under the steps in both rooms; every order records its door (`billing_payments.surface`: cv, room, stakes, linkedin, fuel, pack, filing, myrology). **P4 built 11-28**: the rail runs rooms → "Skills your rooms ask for" (replaces Skill Path; a row opens its room at step 2 on that skill) → all eleven Finlatics programmes, best match first with the why. **P5 built 11-28**: every saved job on an open listing is a room; the nav count and the rail read the ladder. **Found 11-28, not fixed:** Collections (now the Saved tab of `/market`, #73 H1/H5; not re-checked since) shows saved jobs on closed listings as `uncertain` (QA: 2 of 5 closed listings — `is_active` false, `listing_confidence` closed — appear as tailored/uncertain); cause not traced. **P6 built 11-28**: every open requirement in a job room's step 1 opens the builder's gaps session on that row ("Put it on your CV"); fixed on the way, a Skills-map row with no CV line on a finished weave closed the session with nothing on screen. Not yet seen: a latent row surfaced from the room (QA has none). **P7 built 11-28**: `/practice`, `/skills` and `/diary` are gone; every link goes through `prepHref`, every old URL 308s to the matching room and step, any skill a link names opens as a step-2 row, and the Myro Score plus "what moves it" heads the target-role room's step 1. **#67 P1–P7 all on `main`.** P7's link guard read the old path in a `prepHref` doc comment as a link: Frontend CI red from 11-28 21:53, so Railway skipped every worker deploy; the guard skips comment lines (11-30). The three backend endpoints P7 left uncalled are deleted (11-29): `GET /scores/map` (the read-load probe's `cv_library` scenario now times `/scores/me`), `POST /upskilling/gap/{job}/start|submit` and `DELETE /career-skill-path/learning-requests/{key}`; their rows (`quiz_attempts` mode `gap_calibration`, `learning_path_requests.withdrawn_at`) stay. |
| 3 | Repeat | **#61** Myro on Android (TWA), buying hidden, then Play billing | [ARCHITECTURE_APK.md](specs/ARCHITECTURE_APK.md) · Claude | S1–S4, S6–S8 on `main`. S8 closed 2026-11-08: `/account/delete`. Next: S9, blocked on the new upload-key SHA-256. Phase 2 waits on #56. Shivam: D-U-N-S, new upload key |
| 4 | Front door | **#63** Myro in Claude and ChatGPT (MCP). Open door first (§3A, no sign-in): live roles, skills a role or company asks for, demand by city, ghost ads. Then the account door: judged list, add a job, tailor, "I applied" | [ARCHITECTURE_MCP.md](specs/ARCHITECTURE_MCP.md) · Claude | O1 on `main` (`04d5ffe7`); O2 on `main`, six tools on `www.himyro.com/mcp/open`, all six answer from real data. Search fixes (place before window, title match) on `main`. O3 `/ai` built 11-24 on `main`, linked from footer, Settings and privacy. O4 pack ready ([MCP_DIRECTORY_SUBMISSION.md](marketing/MCP_DIRECTORY_SUBMISSION.md)); owed: `main` merge, then Shivam tests and submits. Then P1 skills plugin. O4 directory submit is Shivam's. M1–M3 collide with nothing; M4 needs #62 R3. **Gate G waits on Shivam**: Supabase OAuth server on, after M1–M3 reach `main` |
| 4 | Front door | **#66** landing story: one scroll from "what MNCs hire for" → open jobs → skills → your CV against the job → fill the gap → Meet your reviewer (Shivam, live Human Check slots) → upload; a bridge rail fills as you scroll | [ARCHITECTURE_LANDING_STORY.md](specs/ARCHITECTURE_LANDING_STORY.md) · Claude | Spec 2026-11-26 from a grill with Shivam. L0 built 11-26 on `main`: no GitHub link or open-source claim on any public page; footer adds Founder · Shivam Pathak (LinkedIn). L1 built 11-26 on `main` (`25754735`, `b2cd8d11`): `GET /public/landing-roles` from the market snapshot; dry run on live rows: 8 roles (Banking Services, Software Development, Business Analysis, AI/ML, Project Management, Business Strategy, Business Consulting, Customer Service), compile 824ms, 19 KB. Fills on the first snapshot write by L1 code; a prod-side write drops it until `main` has L1. L2 built 11-26: hero = two-line H1, 8 live chips, level row (thin levels disabled), pick carried as `/cv-preview?role=&level=`; the market snapshot was rewritten by L1 code 11-26 so the chips show. L3 built 11-26: chapter 2 open jobs (pick first, top employers, company rail), chapter 3 skills by role at the picked level, bridge rail sticky under the nav (`overflow-x: clip`; 11-26 phones' global html/body rule moved from `hidden` to `clip` app-wide, so the public nav sticks on every body-scrolled public page at 375; `/signup/institutions` dropped its own `.es-page` `hidden` too). L4 built 11-26: chapter 4 a labelled example (Matched · Rewrite · Missing) with an Upload CV button that carries the pick, chapter 5 the four-step ladder with the Finlatics rail inside it. L5 built 11-26: chapter 6 Meet your reviewer (photo, LinkedIn, agreed credentials) with the live slot count from `GET /public/human-check` and an Apply with your CV upload. L6 built 11-26: chapter 7 "See your gap. Free, no sign-up." with the hero's dropzone and the pick; the four old sections left the landing, and the LLM-runner console (random GPU % and tokens/s, its last mount) was deleted rather than moved to `/intel`. Fixed 11-26: chapters 2–3 counted every `jobs` row as "open right now", closed ads included (Business Analysis 4,807 rows, 2,301 live); the compile now reads live listings only and a version on the payload makes the next refresh rebuild it. L7 built 11-26: after an upload carrying a pick, `/cv-preview` opens on the gap: "N jobs within reach today" (live listings at that level naming 2+ of the CV's skills, of M open), matched / rewrite / missing from this CV, "See N jobs" → sign-up, "Fix my CV" → the playground with rewrites aimed at the role. Fixed on the way (`3e423a7f`, core loop, **wants `main` at once**): since 09-29 the logged-out playground sent every visitor to /login as it opened; no anonymous download since the week of 09-14. L2b built 11-27: "Other role" search past the chips reaches every qualifying family (154 live, 146 beyond the chips) by word root ("data analyst" → Data Analysis); a searched role gets its level row, leads chapters 2–3 and is read against the CV after upload like a chip. Next: L8 apply step. **Shivam:** GitHub repo private or not |
| 4 | Front door | **#64** brand distribution: one command per issue kit (B1), issue 021's kit (B2), kit → tracker (B3), slides a phone can read with one caption per post (B6), a missed posting slot opens a Notice (B7) | [ARCHITECTURE_BRAND_DISTRIBUTION.md](specs/ARCHITECTURE_BRAND_DISTRIBUTION.md) · Claude | B1, B3 and B2 Built 2026-11-15. B4 and B5 retired 2026-12-12 with Publish to Instagram: every post goes out from Chrome. B6 and B7 spec 2026-11-17; B6 never holds a slot, LinkedIn tracker settled against the live pages 2026-11-17 (nothing posted there since 23 Oct). Carousels are told as a story, and LinkedIn takes them as a boostable PDF document (026 rebuilt 18 Nov, 023 and 021 on 19 Nov; NEWSLETTER_STANDARD.md) |
| 4 | Front door | **Marketing agent**: brand, distribution and outreach as one agent, in two voices (Myro's, Shivam's) | [AGENT.md](marketing/AGENT.md) · Marketing | Decided 2026-12-12, brief on `main`. Every channel posts from Shivam's Chrome, and nothing goes out without his "post it". **Unattended posting is held until he is content with the content**, so engineering builds none of it yet: approval bound to a hash of the copy (today `approve_message` stores status, reviewer and time only), the sweep with the OUTREACH caps and a missed-slot Notice (#64 B7), a pause switch. Owed: the weekly signup report as two lines (public channels, partner doors). Publish to Instagram retired 2026-12-12 |
| 4 | Front door | **Free PDFs page**: every newsletter PDF and the Finlatics docs Shivam names, free to download on one page | no spec yet · Marketing supplies the list and copy, the intern builds the page (task 5) | Decided 2026-12-12, not built. Instagram's bio does not point to it (the bio link stays the CV upload and match pitch, Shivam 2026-12-12). A new page must be linked from somewhere a person walks (`check:reach`): the footer or the Prep room, the intern picks in his PR |

**Cursor stopped working on Myro on 2026-11-23 (Shivam); every Cursor item is Claude's. #56 S3–S5 first, then this order (Shivam, 2026-10-14; #61 added 2026-11-03):** #57 → #58 → #61
Phase 1 → #60 → #56 → #61 Phase 2. The biggest absolute leak first (553 of 1,002
never upload; 511 arrived by partner SSO, 22% of them upload), then collected →
tailored (26%); the app next (Shivam, 2026-11-03: "ready for an APK next"); #60 once
jobs flow again; pay after the value. #61 S5 shipped with #58 S5 (`4b9be63d`). S1–S4 and S6–S8 are on `main`. The next open slice is S9, blocked on the new upload-key SHA-256. #60, #56, and #61 Phase 2 were not started.

Specs built from, each slice its own commit with six gates green:
PAYMENTS (#56) · FRONT_DOOR (#57) · CV_TIER_A (#58) · GOLDEN_DIGEST (#59) ·
SKILL_EVIDENCE (#60) · APK (#61) · RETENTION (#62) · MCP (#63) ·
BRAND_DISTRIBUTION (#64) · LANDING_STORY (#66).

---

## 1 · FIND THE JOB

**The corpus is the scraper repo's (Shivam).** Not landing daily (§SHIVAM); when it
lands, 2–3k rows, 04–05 UTC. 54,870 active on 2026-10-18. This repo only reads jobs;
never measure ingestion with `jobs.ingested_at` (an extension save masks a stall).

**#60 Skill evidence — [ARCHITECTURE_SKILL_EVIDENCE.md](specs/ARCHITECTURE_SKILL_EVIDENCE.md)
(Shivam, 2026-10-07; rewritten 2026-12-04/05). On `main`, table approved.**
Zinnov's card read "0 of 8 skills" beside a 4.2 judge score: Stage A found Private Equity
and Due Diligence and kept a genetics skill, an SEO tool and "Automotive Manufacturing" by
name length. Now commas end a phrase, one-line postings (79% of live jobs) keep a
requirements section, the employer's own text (About us, EEO, "Requisition Id") is not
evidence, 116 ordinary words never stand for a qualified skill, generic skills need title
or requirements evidence, tags rank by evidence, and a job may carry only the skill domains
its industry or role hires for. Uniform pass (Shivam, 12-05): one reader per question —
`posting_sections`, `skill_gate.judge`, `role_function` — and a Career Band is the band of
the role function; a per-process non-determinism in Stage A fixed. Every place Myro holds one
job fact twice is counted daily and opens `disagreement:<fact>`: today, if every live job
were stamped, the scraper's band disagrees on 5.2% (2,846), the enrichment `role_domain` on
39.9% (17,801), 5,206 jobs have a band the SQL feed cannot see, 635 have no industry.
Forward only: old rows stay, `jobs.role_function` is stamped from now on. Audit (before =
`7ff69f02`): tags per job 8.2 → 8.6, anchors lose ≤0.17% to the rules. Open: Design &
Creative and Policy & Social Impact table rows (Shivam); the SQL feed reading the
role-function band; S5 Notice belt; S6 one name-forms rule for CV and job. Claude.

**#65 Target pay — [ARCHITECTURE_TARGET_PAY.md](specs/ARCHITECTURE_TARGET_PAY.md)
(Shivam, 2026-11-25). C0 built on `main`; C1–C3 not built.** Pay bands are on 1 of 1,936
verdicts since 11-09, and 0 of 1,120 real users have a pay floor or an expected CTC.
C0 fixed 11-25: the on-demand verdict write dropped the band, `pick_reason` and `breaks` (one `verdict_columns` now); done when ≥70% of new verdicts carry a band. Then: target =
`expected_ctc_lpa`, compared on the card and never sent to the brain, plus a Pay
group in Pre-flight. Q1 decided 11-25: the target is total CTC. Q2 decided 11-30: pay is on the card only and does not reorder the list in v1.
Claude.

**#74 · The judge reads the first 800 characters of a description (known,
Shivam 2026-12-11). Open.** `candidate_pool`, `on_demand` and `job_matcher` cut
`job_description` to 800 before `llm_ranker`, whose own cap is 6,000. 49,127 of
49,915 described live jobs are longer (median 2,982), so a verdict often rests
on the company's About-us and the opening duties, not the must-haves. Reading
more costs more per judgment: decide the length with the cost per verdict in
hand before changing it. Owner: not yet named.

---

**A full run closed jobs that were still open: Accenture (2026-11-02).** Workday's
listing stops at 2,000 while its facets show 34,608 Accenture jobs in India, so a
run called the source complete and closed the rest. Fixed by
[myro-job-scraper#10](https://github.com/shivam07-hub/myro-job-scraper/pull/10)
(`687aebca`): such a run records `partial` and closes nothing. All 2,244 checked on
Workday: 2,102 open and reopened, 12 false notices to real people withdrawn; 142
unproven (126 refused with a 403, 16 with no apply link) left closed. Proved on the
next run: Accenture read `partial`, "source listing stopped before its end"
(2026-11-03 05:04 UTC). Reading past 2,000 needs the listing split by facet:
Not split (Shivam, 2026-11-30): `myro-job-scraper` folds near-identical jobs into one card
with many links and one stored description, which carries the volume. When that ships,
this repo's card, Apply and liveness must read every link on a folded card; today each
reads one. Owner: Claude, once the scraper's schema lands.

## 2 · APPLY

The north star is measured here and is near zero: 2 people, 2 applications, ever,
and 4 Yeses not rated yet (`loop_reach.py`, 2026-11-02).
The capture is on `main` (`3ff55125` "Did you submit?"; `a624c2e1` Apply after
download). QA check **A1** below: Apply opens the company's own posting.

**Jobs2Web Apply links land on the company homepage (found 2026-11-02, owner
Shivam: merge).** Stored `/talentcommunity/apply/<id>/` links answer 301 to `/`
for a person too. 5,412 live rows across 14 employers carry one. Fix:
[myro-job-scraper#9](https://github.com/shivam07-hub/myro-job-scraper/pull/9)
stores the job page; the next crawl after merge corrects existing rows. Once no
live row has that path, delete `_listing_page_url` from
`job_listing_verifier.py`.

**Apply funnel, measured by door (2026-10-13, DECISIONS APPLY1/APPLY2).**
Extension 0.2.5 is live on the store since 2026-10-20 (seen 10-22): Page Entry,
"I applied", and the form fill — after the web Yes ("Approve this CV for
filing") it fills the company form, attaches the tailored CV, stops on Submit,
and **Save the confirmation** writes `applied` with door `filing_receipt`.
`loop_reach.py` reads clicked → asked → answered → applied per door, plus the
leading number (tailored apply-outs on ≥3.5 jobs). **2026-10-13 → 10-19, real
accounts: 1 person, 2 clicks, 2 asked, 0 answered.**
**Read 2026-11-02, since 10-20:** 6 asked (3 people) · 4 clicks, 2 answered (1
person), 0 Yes. Too few to redesign from. **Next:** read again as clicks grow.
Asked ≈ 0 → people never return to the tab; asked > 0 and answered ≈ 0 → the
prompt is ignored. Redesign from that, in Myro (no email — APPLY2).

**Myro Supported — an opening whose application lives on Myro (internships
built 2026-11-07/08; jobs on the same door 2026-11-15).** `/recruiters` is her
door: a paid internship or a job, how many people on Myro it reaches as she
types, then the opening and who applied. The seeker's accent is "CV for this
role" (the existing tailor, which spends coins). Apply here sends that CV,
refusing the master upload. Each applicant's view is that CV frozen at his Yes,
his Myro Score and skills, with Shortlist / Pass beside his own record. A post is held
(`hosted_review=pending`) until Myro clears it at `/admin/internships` (owner
operators in `growth_operators`, linked from `/admin/growth`); each new post
emails `OPS_ALERT_EMAIL` with that link. Every cleared post shows to every seeker
in a band above their judged Jobs list (Shivam, 2026-11-08: show all while there
are few), the ones he fits first (`private.hosted_fit`: intern/entry target, city,
a listed skill — the same rule as her count); a card leaves when he applies or
skips it. The Myro Supported chip only appears while one is live. 0 hosted posts
exist (checked 2026-11-17 and 2026-12-12). The jobs constraint
(`20261115193000_myro_supported_jobs.sql`) is on prod since 2026-11-17. The
"CV for this role" gate counts any non-baseline `cv_versions` row; it holds
since #62 R0 reached `main` (11-18), when opening the page stopped writing one.
The Internships page lists internships only; a Myro job shows on Jobs. The
review and go-live emails say job or internship.

Decided by Shivam, 2026-11-17:
- **Job fit by experience (built 2026-11-17, on `main`).** The job form asks
  years (from, required, 0 = fresher; an optional to), stored in
  `min_years_experience` / `max_years_experience`. For a job, her count and his
  "fits" are city + a listed skill + the `candidates_for_user` level rule: the
  job's from is within reach of the top of his span (years +- 1; else his
  target level's span; else open, so someone who never said is counted). No
  ceiling, as on Jobs. Only 44 of 1,108 seekers have `years_experience`
  (checked 2026-11-17). A seeker with none is asked once on the apply page of
  a job that states years (`PUT /onboarding/target/years`); it never blocks
  Apply. Internships keep the intern/entry rule
  (`20261117230000_myro_supported_job_fit.sql`, on prod). The count for a job
  reads every profile: ~220 ms, debounced 400 ms on the form.
  Walked on 375px 11-17 with the local API: Bengaluru + SQL, from 0 → 5 people;
  from 3 → none; internship → 3. The years ask is unwalked until a job exists.
- **Real startup openings on Myro.** Each startup posts from its own
  recruiter account and sees its own applicants (Shivam, 2026-12-12; replaces
  11-17's one Myro hiring account, whose poster page has no CV download).
  **Owner: the intern**, who brings the startups in; Shivam clears each post.
  The steps are task 2 under INTERN below.

**Form fill has never run for anyone (measured 2026-11-02).** 0 rows in
`job_filing_authorizations`, test accounts included, and `/filing/answers` refuses
without one. The store lists 3 users. Through the real gate: 24 people tailored
29 jobs, 6 of those jobs are gone, 13 judged ≥3.5, 1 passes today, and its drawer
(the only place the Yes lives) was never opened. Of the 13: 9 closed, 5 carry a
side-role overlap, 2 unconfirmed. `career_profile` has no real row, so form fill
would leave pay and notice blank, but that is not the constraint: do not build the
ask until a filing Yes exists.

---

## 3 · REPEAT

**#59 Golden-list digest (Shivam, 2026-09-30) — [ARCHITECTURE_GOLDEN_DIGEST.md](specs/ARCHITECTURE_GOLDEN_DIGEST.md).**
`golden_list_since` is live (`20261007120000`) and batch 1 is stamped — four
people (Shivam confirmed 2026-10-07; names kept off this public repo).
The golden list IS the instant-seeker list: one column,
`user_profiles.golden_list_since timestamptz` (empty = not on it). Shivam sends
names; an agent matches, Shivam confirms, the agent stamps. The digest goes only to
active members: first "you tailored a CV for X — apply", then new Apply-grade jobs
with a Tailor CV link · at most one per 3 days · only when something exists ·
one-click unsubscribe · 0 judge calls.

**Closed listing → next hunt (LOCKED 2026-09-14).** One complete miss — or any
other gone-signal — writes `closed`, the Collection card poofs, and people still
sitting on it get one `listing_vanished` notification. The tailored CV and its
pointers stay (aspiration signal, not a hunt). What is NOT built: the path after
that ping that gets them onto the next live role and through tailor + apply
faster. Do not add a Closed chip back.

---

## 4 · FRONT DOOR — #57 · [ARCHITECTURE_FRONT_DOOR.md](specs/ARCHITECTURE_FRONT_DOOR.md)

After upload, one screen: **"Which job do you want?"** → paste a link or JD (the
existing import, `/jobs/import/*`) · save from any site with the Chrome extension
(desktop only, `EXTENSION_WEBSTORE_URL`) · show me jobs that fit. Every choice
lands in the tailor playground. "Paste a job" also sits at the top of /market and
on mobile. Direction moves **after** the first tailored CV. Target: upload →
tailored CV downloaded in **<10 min, ≤5 clicks**, read from `core_loop_events`.

S0–S5 built 2026-10-14, on `main` 2026-10-17, door telemetry on prod from 10-18.
**Measured 2026-10-19 (real accounts): 36 signups since 10-14 → 10 uploaded →
8 confirmed skills (2 stopped there) → 2 tailored.** Every real person who saw the
door picked "Jobs that fit" (4 of 4: 3 in the lost beacons of 10-17/18 —
FRONT_DOOR §7 S3 — and 1 on 10-19);
none pasted a job. The all-time upload rate is 45%; this week's is 28%.

**U4 desktop run, 2026-10-19** (QA account, dev, Amazon BA link): the door renders
and Paste → review → playground works. Found on the way:

- **FD1 · reading a pasted link — FIXED `515fd697`.** The 31–45s was a dead free
  model at the head of the lane (removed `fe62760f`), not the JD rewrite (30/31
  sentences came back verbatim). The real fault: 5 of the 18 biggest hosts gave
  the reader no text at all (Workday, Oracle Cloud — Kotak, the largest — and
  Infosys draw their posting with JavaScript), so the paste failed. Now
  `job_link_reader` answers cheapest first and logs
  `metric job_import.read source= ms= host=`: **corpus** (89.8% of live jobs carry
  their `job_id` in the link; one primary-key lookup + `page.same_page`; saves the
  listing itself, no `ext_` copy) → **JobPosting** (schema.org on the page) →
  **model**. Verified on real links: Genpact/Workday, Lever, Qualcomm, Amazon,
  Axis, Infosys from the corpus in 0.1–0.2s; Accenture from its JobPosting in
  ~2s; a pasted Genpact link saved as `JR10022480` with no `ext_` row. On `main`
  10-22; the `source=` read is in the next bullet.
- **A link from a job board does not read (measured 2026-11-02).** 11 real links, 0
  read: LinkedIn 5, Indeed 3, Naukri 3 (live that day). 4 links to jobs Myro holds
  read in ~1s. So a board link now says so at once and opens one box for the
  description; Myro reads the role and company from it (`source=board` counts
  arrivals). FD1's owed `source=` read: prod logged 0 reads 10-26 to 11-02, on 1 import call, so there is nothing to split yet. **The
  door is not leaking:** 22 saw it, 21
  took Jobs that fit, 18 finished. 6 people tried Paste or the extension for
  3-16s, 5 of them went on to Jobs that fit; logs show no read for the 2 paste
  clicks they cover (10-30, 11-01).
- **15,075 live listings carry no description** (2026-12-11; 4,279 on 10-20):
  Workday 9,195, the scraper's per-run detail-read budget (Accenture 6,531;
  Workday answered 429 to a plain read); Oracle 5,427, Kotak's records carry no
  description at all. Since 2026-12-11 they are in the pile, judged on the title
  (`llm_ranker.TITLE_ONLY_JD`), their cards say "Title only", and a verdict is
  re-read when the text lands (`jobs` trigger). **Open (Shivam, 2026-12-11):**
  - *Workday read budget* — worth spending only once similar openings combine
    into one card (the scraper's volume-hirer role cards; Myro's pile already
    reads one company + title + place once). Owner: Shivam, scraper repo.
  - *Tailoring a title-only job* — **built 2026-12-11**: tailoring reads what
    the company most likely asks, written once per job from the role's
    described postings (`inferred_description`, CONTEXT → Lane C). Closed when
    a real person tailors a title-only job (`metric inferred_description.written`).
    Years of experience are Myro's to state, not the model's (fixed same day: a
    mid-level Kotak Credit Manager read from lead-level postings had asked for
    "8-10 years"): only the job's own listing, or two postings at its level that
    agree, set the figure (`years_to_state`).
- **FD2 · door to Download — FIXED `8c372968`: 12 clicks → 5.** Paste a job (1)
  → paste the link, it reads itself → Tailor a CV for this (2) → Mentor is
  already open → Weave now · 50 (3) → Take all (4) → Download (5). A job CV that
  was never tailored opens on Mentor once per job, which is aimed at the 4 of 6
  people who opened the editor and pressed nothing. Verified end to end on a
  local backend: `editor_opened → mentor_opened (auto) → weave_ran → review_done
  (take_all)`; a reload lands on the paper. On `main` 10-22. **Read 2026-11-02,
  real accounts since 10-22:** `editor_opened` 3 people, `mentor_opened` 3,
  `weave_ran` 0, `review_done` 0. All 3 stop at Mentor; cause unread. The
  question is how many answer before "Weave now". Cost of the design: fewer gap
  answers banked.
- **FD3 · Small.** The "Untitled role" header while the job loads is fixed
  (`359f4124`, on `main`). Open: on Collections (now the Saved tab of `/market`, #73 H1/H5), "Add a job → Save" left the
  Saved tab at 0 until a reload. `useManualAdd` already refetches on save and has
  since 09-02, so the cause is elsewhere; it needs a reproduction on the QA
  account. And a pasted job reads "Myro found": `resolve.py` labels any job in
  the match stack `myro`, and `job_applications.source` cannot tell a paste
  apart (every save writes `user_discovery`), so fixing it means recording the
  door at save time.

T1 findings from the same run are under §5.

**U4 phone run, 2026-10-22:** passes at 375px — door → Download in 5 taps and a
paste. Its five fixes are on `main` (ARCHIVE 2026-10-22). Open:

- **FD4 · the weave outlives its client — on `main` (`dd629e10`).** Server
  74.5s, client 60s: "Request timed out." while the server delivered and
  charged 50, and a Retry before it finished paid for a second run. Measured
  on `coin_ledger`: **12 of 23 weave charges ever came within 3 min of another
  on the same job**; one real person paid **10 × 50 in 42s** on 2026-10-21 —
  `main`'s client put the last question back on screen mid-run, so each
  "Skip & weave · 50" started another run (client half `8c372968`). Now: one
  run per (user, job) holds a Redis claim; a second POST gets 409 and the GET
  reports `weaving`; the work is bounded at 240s, under the 300s claim. A
  timed-out POST reads the GET until the proposal lands or the run stops. Both
  commits on `main` via #344; closes when one real weave hits the claim. On
  `main` the claim is `paid_run` (409 `run_in_flight`, client
  `lib/run-wait.ts`), shared with the outreach pack and the day-of brief, which
  carried the same race (GET `building`; 0 real buyers of either 2026-10-22).
  **Refunded 2026-10-22 (REFUND1):** the 9 duplicates of `2ec5bfb0…` (450, ledger rows
  1671–1679, bell row "450 coins returned · Your Cargill draft is waiting.").
  Same-job charges inside 3 min must read 0; read 2026-11-02: no weave charged
  to anyone since 10-22, so that proves nothing yet. Railway, read 10-22: the only prod
  weave runs are that burst — 10 POSTs, 37–60s each, none past the client's
  60s; the 74.5s run was a local backend. Authored 503s pass the boundary
  (`ServiceUnavailable`); still blanked: onboarding first-role save, account
  setup, engagement sale.
- **FD5 · a paid weave that changes almost nothing — price half on `main`
  (`2153c9a1`, DECISIONS WEAVE1).** One real person paid 50 for a
  summary-only draft (2026-10-19); the guard refused 4 of 5 roles on the QA's
  last three runs. A weave now costs 50 only when it rewrites or trims a role;
  buttons read "Weave now · up to 50". Forward only — no refund for the
  10-19 draft. **Open: the guard itself.** Railway read 2026-10-22: no
  `role_guard_failed` lines yet (on `main` since 10:15 UTC, no real weave
  since). Cached proposals: real people 3 of 5 roles refused, QA 4 of 5. The
  metric now names the rule that refused a role: `rule=foreign_number`,
  `number_lost` or `substance_lost` (`025de18d`, on `main`). **Next:** once
  real weaves run on it, read the `rule=` split before loosening anything.
- **FD6 · the summary named the seat twice — fixed `228b94c8`, on `main`.**
  `names_seat` counted only the employer, so "Currently serving as GTM Business
  Development Manager, …" got "… Manager at Capgemini." prepended. It now counts
  the current role too.
- **FD7 · closed with #61 S6 (2026-11-07).** The phone rail shows "Your CV" and "Your job". A failed onboarding read retries instead of inviting another upload.

---

## 5 · TAILOR + DOWNLOAD — #58 · [ARCHITECTURE_CV_TIER_A.md](specs/ARCHITECTURE_CV_TIER_A.md)

On `main`: S1 a blank certification is not a section (`240062eb`) · S2 a tailored
CV cannot invent a role (`7956792a`) · S3 a master rewrite keeps sections the
schema cannot name (`041d2cc3`) · S4 the page meter measures the export and never
refuses a download (`332bec91`). S5 (add a role or project, and the phone writes
the open CV) is closed — ARCHIVE 2026-11-04, `4b9be63d` on `main`.

**T1 findings, U4 run 2026-10-19** (Amazon "Business Analyst, Support, Supply
Chain", QA account):

- **Coverage — FIXED `19dd2389` (Shivam's call, 2026-10-19).** It was near
  zero for everyone since July: all 52 cached panels on prod (676 requirements,
  29 people) had 9 covered and 0 by a CV line. Until 10-17 a cosine band nothing
  reached (requirement ↔ bullet scores 0.16–0.43); since `3b29c282` a phrase rule
  that missed real evidence and proved 63 of its 68 lines on one word ("plan"
  proved "Plan and budget projects"). Now (ARCHITECTURE_JD_REFLECTION.md §0):
  named tools by string; everything else one judgment-lane call per (person,
  job) panel over each requirement's top-3 lines by cosine — stories, bullets,
  skills line, summary — and each proof must quote the words that show it.
  Every reader (interview, weave sole-proof and `why`, projection, Match Eval)
  takes the panel's verdicts. Old panels re-judge on their person's next open.
  Re-judged on prod data, nothing written: QA 1 → 4 of 12, `8ff0c622` 0 → 7 of
  14, `9c360957` 0 → 8 of 14. A panel now takes 9–45s once (was 31–70s: story
  recall is one batch, not one per requirement); the judge call alone is 4–40s.
  Still lenient at the edges: ESG reporting proved "reports on global real
  estate portfolio performance". **Owed, on `main` 10-20:** re-run the method
  above on fresh panels and read 20 proofs by eye.
- **Match reads 0 for almost everyone.** `matchScore` = coverage % − content
  penalty, clamped at 0 (`match-score.ts`). With honest coverage the QA job reads
  33 before the penalty. Decided 2026-11-30 (MATCH1): the penalty leaves the
  number; CV issues stay in the fix list.
- **Two numbers called "match" for one job (found 2026-10-23, making the
  launch videos).** The card's ring is the Match Verdict `match_score` ("82
  Strong" — CONTEXT.md calls it the ONE fit number). The editor header
  ("/100 · Match", `playground-header.tsx`) and the apply window ("match for
  this job", `apply-modal.tsx`) show `matchScore` instead — coverage minus the
  content penalty (`use-playground-model.ts:121`). A person reads one "match"
  on the card and a different one at the moment they apply. **Decided
  2026-11-30 (Shivam, MATCH1): two names.** "Match" is the judge's number on the
  card and in the Apply window; the CV header reads "N/M asks proved", with no
  penalty. Built 2026-11-30 on `main`: header, gap session, Apply window.
  Measured that day: 34 of 43 real coverage panels prove 0 asks before
  tailoring, so most people will read "0/N" until Mentor closes one.
- **Copied list markers — FIXED at upload `5ad8f6cc`; offered on the CV page
  `d197a058`.** The parser copied bullets verbatim, so "▪ Built…" was stored and
  the page drew its own mark in front: "• ▪ Built…". Uploads now drop it. The 24
  people whose stored master still carries one (5 active in 30 days, 2 in 7)
  get a Weak `ats · layout` row in the CV editor's Fixes queue — "11 bullets
  print a second mark" — and "Fix all" cleans the open document through the
  editor (undo brings it back). Nothing runs unasked. Upload and page read one
  set of cases (`frontend/lib/cv/list-markers.cases.json`, tested on both
  sides). Verified on the QA master: 11 → 0, every bullet kept, saved.
  **Gap:** the phone editor has no Fixes queue, so a phone-only person is not
  offered it.
- **Tailor with Mentor "Surface a hidden skill" looped on Try again — built
  2026-12-01 on `main`.** Shivam hit "The rewrite dropped real numbers from
  your line" + Try again, with no way on. Cause: the weave edit (`e1c620b9`)
  reached only the blocking variants path; the gap session streams, so it ran an
  open reframe, the model dropped "50+", the guard rejected it, and retry re-ran
  the same reframe. Now `prepare_rewrite(weave=)` serves both paths and the
  surface card sends `intent: "weave"`; a failed draft offers Skip beside Try
  again (a card moves on, marked skipped; a claim row goes back to its button).
  Tests pin both. Not yet seen live: one real surface card after `main`.

Tier B (#48 user-titled sections · #51 outcome not digits · #53 loss notice and
restore · #54 nine screens) is parked until front-door numbers exist — ARCHIVE
2026-10-19.

---

## 6 · PAY — #56

The ₹199 Apply Pack: 500 coins + one 24h Human Check, sold from the out-of-coins
modal and from "Human check before you apply" (ENG2). Nothing opened that modal from
2026-06-16 to 2026-12-11; since then every coin shortfall opens it (HTTP and stream),
and `xp_gate_modal_shown` counts how often. Spec, slices and Shivam's
checklist: [ARCHITECTURE_PAYMENTS.md](specs/ARCHITECTURE_PAYMENTS.md).

**#68 AI pricing, open tasks** ([ARCHITECTURE_AI_PRICING.md](specs/ARCHITECTURE_AI_PRICING.md) §4; J1 on `main` since 12-10; P3 `3f0518bf`, P4 `1a783b18` and P5 `b66aa4d0` closed 2026-12-12 — ARCHIVE).

| Task | What | Done when | Owner |
|---|---|---|---|
| **First real pass** | A real person opens a job pass (`select count(*) from job_passes`: 0 on 12-11). Closes J1: a core-loop item is closed when one real user has hit it. | One non-test `job_passes` row, ledger row `action = job_pass` beside it | Shivam's users; Claude reads it |
| *Parked* Mentor on a job | Server already takes `job_id` on `/mentor/converse` and counts turns on the job's pass, waiting for the platform-wide Mentor chatbot integrating Myro. No open backlog item for that chat yet; parked 2026-12-12 (Shivam). | A Mentor message on a job moves no coins on an open pass | ARCHIVE 12-12 |
| *Parked* career material + story answers | `career_ingest` (50 coins) queues its AI, so a fair charge needs the worker to settle once per press after the stories are written. 0 presses in the 60 days to 12-11. Build when someone presses one. | | ARCHIVE 12-11 |

---

## PREPARE — parked

Parked 2026-10-14 (Shivam) until **20 people have applied** — Prepare serves people
who sent an application, and 3 have: #45 evidence bank, CS-12, CS-14, CS-15, and
(2026-10-19) CS-16 the role-fold receipt. One line each in ARCHIVE.

---

## GATES — not a step

- **#16 DB capacity — Pro done, compute stays Micro** (Shivam, 2026-10-14).
  Pro lifted the Free size quota that RESTRICTED the project 2026-10-06 22:53 →
  10-09 13:35 UTC. Small was declined (cost). Compute stays Micro:
  `shared_buffers` 224 MB, `max_connections` 60. Do not resize. The ~300ms floor,
  and any read that clears 2s only because the database is this size, stay until
  a query gets cheaper. History: ARCHIVE 2026-10-02 · `ARCHITECTURE_READ_PATH.md` §19.

---

## RELIABILITY — Notice close-out (grill 2026-10-10, Shivam)

Locks: the closer runs from pg_cron (02:30 UTC, 06:30 retry) via
`POST /internal/notice/close`; Notice writes are off the request path; a slow
query opens only at ≥2,000ms; the Railway death harvest is gone. ADR-0021
amended. History: ARCHIVE 2026-10-10, `ARCHITECTURE_READ_PATH.md` §23–25.
Agent-owned. Railway keeps deploy logs 7 days (measured 2026-11-02): read inside that.

- **R3 · Live latency — read 2026-11-02: three routes worse than baseline.** The
  10-12 → 10-19 logs are gone, so `route.latency` 10-26 → 11-02 instead (server
  time, summed buckets, upper edges, cold and warm together; table in §25). p50
  then → now: `/jobs/feed-state` ≤50 → ≤500 (n=62), `/companies/{c}/jobs` ≤100 →
  ≤750 (n=2,693), `/partner/v1/sso/session` ~1000 → ≤3000 (n=21). confirm-skills
  held at ≤3000 (n=14) and leaves. `/jobs/at/{c}` has 2 samples, still owed. Not
  on the list and slowest of all: `GET /jobs/feed` p50 ≤3000, p95 over 8s (n=420).
  **Next:** `/read-path-perf`, `/jobs/feed` first.
- **R9 · Drain wall time — the hour is the work; the lost days were deploys.
  Fixed `ff636796`, on `main`.** 11-03's drain floored ~19k jobs in about 63
  min, so an hour is the work, not the claim cadence. The lost days: a deploy
  SIGTERMs the drain and RQ never retries a job killed that way. On 11-02 nine
  worker restarts in 3h17m (05:10 → 07:53 UTC) killed the drain for 12,780 jobs;
  nothing ran in the 9.5 quiet hours after, and they waited for the next scrape,
  25h. 10-27's 3,554 jobs waited a week, and 10-17 was the same pattern. This is
  the `dead_man:skill_floor` failed-close. Now each worker boot queues a drain
  under its Railway deployment id. Live on the worker 2026-11-04 11:53 UTC: both
  replicas logged `metric skill_floor.boot_drain_enqueued`. **Check:** the next
  scrape's jobs settle within about an hour, even on a busy push day.
  2026-11-30 (`e2732a87`, on `main`): boot drains claimed with no owner, so a
  failed batch's retry could not take it back. 183 jobs waited 48 min on 11-29.
  Every drain now owns its lease (`scrape:<run>`, `boot:<deployment>:<replica>`)
  and retries for ~21 min. The 57014 under it is fixed too (`20261130140000`,
  applied in prod 11-30): the role-family trigger ran once per skill row, ~12×
  per job, and re-read the excluded clusters on every joined row. Now it is
  statement-level, once per job. A 1,008-row chunk went from ~6 s to 1.4 s cold
  and 0.35 s warm, identical columns on 84/84 jobs (measured in prod, rolled back).
  **Check:** no `job_skills` 57014 in the next scrape drain's logs.
- **R10 · Load off Micro, not a bigger Micro** (2026-10-14). The wait is the
  database, not the app (100 threads, 40 in-flight reads, 100-conn pool already).
  Shipped: `9d4ad00d` (an inert verifier result no longer rewrites the `jobs`
  row; on `main` since #342) and five idle `jobs` indexes dropped
  (`20261015140000`). **Next:** one fresh `pg_stat_statements` window for `jobs`
  HOT share and verifier UPDATE volume, against the 2026-10-15 window in
  `ARCHITECTURE_READ_PATH.md` §28 (HOT 4.9%). `claim_verify_targets` was still
  2.3s a call there. Memory: `docs/agent-memory/project_micro_load_unload.md`.
- **R13 · Six reads still slow on their own (digests 11-01 → 11-02).** Opened
  outside a stall, so each is a real query → `/read-path-perf`: `_compute` 83→88,
  `_job_demand_counts` 11→14, `fetch_company_jobs_page` 728→730,
  `list_internships` 10→12, `_company_has_listing` 8→9, `list_top_companies_at`
  13→14. The `slow_read` rows opened by past stalls stay until a new proof closes
  them.
- **R14 · Skill Floor Queue S2: drop the bookkeeping from `jobs`** (agent, after
  proof; [ARCHITECTURE_SKILL_FLOOR_QUEUE.md](specs/ARCHITECTURE_SKILL_FLOOR_QUEUE.md)).
  S1 has been live since 2026-12-09: the queue table owns lease, verdict and
  floored, and the 5 queue functions read it. Nothing reads
  `jobs.skill_floor_attempted_at`, `skill_floor_claimed_at`, `skill_floor_claimed_by`
  or `has_skill_floor`. Their 3 partial indexes (`idx_jobs_missing_skill_floor`,
  `idx_jobs_skill_floor_pending`, `idx_jobs_floorless_live`) have no reader.
  (`skill_judged_at` and `idx_jobs_awaiting_judgment` went with Stage B,
  2026-12-11.) **Shivam said yes 2026-12-09**, gated on proof: once the next
  scrape's jobs show up in `skill_floor_queue` and get attempted and floored
  there, drop the 4 columns and 3 indexes and stop the trigger's write of
  `has_skill_floor`. At
  07:43 UTC 12-09 no scrape had landed since 12-06 23:51, so the proof is owed.

---

## AUTHED QA CHECKLIST — the CV machine (from the beta ledger, 2026-09-30)

Agent-owned; the phone checks U1–U3 are the intern's (task 4). U4, #57's acceptance, passed 2026-10-22 (ARCHIVE). A check that fails
becomes a fresh item with evidence; one that passes is struck. Report ids point
into `docs/beta-testing/closure-ledger/beta-feedback-closure-ledger.jsonl` (git).
Phone checks: `npm run qa:mobile` logs in, walks 20 surfaces × 2 themes at 375px
and asserts contrast, squeeze, reach, theme and tap size (credentials in
`frontend/.env.local`); `/dev/phone` is the 375px lab. Neither is a real phone.

- **U1 · Upload on a phone.** Android Chrome, mobile data, a normal PDF: progress
  shows at once, the screen never freezes, it finishes or fails *with a reason*,
  and a retry does not make you pick the file again. *17 reports* — 20 25 30 45
  63 71 75 76 97 111 141 144 (stuck at 20%) 145 146 147 + one unnumbered; same
  hole as the 221 `signed-url` starts with no terminal outcome (#16 §3d).
- **U2 · Hard PDFs parse.** Two-column layout, LinkedIn and GitHub as embedded
  hyperlinks, 10th / 12th / college percentages kept apart, stack skills (HTML,
  CSS, JS, MySQL) detected. — 36 46 72 100 105 133. *Scanned/image-heavy PDFs
  are read by the vision model since 2026-11-22 (CV Reader, CONTEXT.md); a real
  phone photo and a real scan on prod are still owed.*
- **U3 · Onboarding on a phone.** The primary-role step waits for your choice;
  every seniority option is tappable. — 96 143
- **T1 · Paste a JD → the CV actually changes toward it.** Bullets rewritten
  against the JD's terms, not generic "add numbers" tips. — 31 66 90 148
- **T2 · Tailoring never swaps in a life you did not live.** Acceptance for the
  fabricated-role guard (grill D7). — 73 126
- **T3 · After a tailored CV, you can find it and act on it** (edit, download,
  apply). — 24 114
- **A1 · Apply opens the company's own posting and never hangs** — not a Google
  search, not an aggregator. — 22 112 128

Archived, not checks (non-machine themes): score unexplained or target role not
editable (11) · job relevance, thin fields, senior roles for freshers, location
and fresher filters (13) · slow score or tab switches (6) · Skills/Forge (9) ·
Tracker (3) · no problem or not actionable (~25).

---

## SHIVAM

- **Brand, agreed 2026-11-02; all need your login.**
  1. Change the Instagram and LinkedIn profile text, and upload the LinkedIn cover
     image: [INSTAGRAM_PROFILE.md](marketing/INSTAGRAM_PROFILE.md).
  2. Mark LinkedIn issues 020, 022 and the loop video posted in `/admin/growth`,
     with their links. They are live, and the rows still say unposted.
  3. Listen to the fill reel's soundtrack before Sat 21 Nov, and the match reel's
     before Sat 28 Nov.
- **Set `JOB_SWITCH_ADMIN_TOKEN` on mirror-backend-dev and mirror-backend-prod.**
  It is the reviewer token for the ₹99 plan and AI audit queues. It is unset on
  both (checked 2026-11-08), so those endpoints answer 503.
- **Key rotation after Railway's 2026-10-21 incident.** The steps, their order and
  what each one checks are kept off this public repo, in the agent's private
  memory on Shivam's laptop. Ask an agent for the list.
- **Scraper: not landing daily.** `job_source_runs` shows 10-14 → 10-20, 10-26 →
  10-27, 11-02 and 11-03, nothing on 10-21 → 10-25 or 10-28 → 11-01 (checked 11-03); was
  no feed 10-01 → 10-14. The 11-02 run after the 10-29 company repairs: Meta, EY
  India and BDO India read `complete`; ANZ Bank `partial`, 11 of 482 (2.3%, under
  the 50% floor).
  Still yours: club repeated openings of the same role at one company into one
  role, so a count is the unique roles that company is hiring for, not a row
  per city or link. Last measured 11-03: Axis Bank 14,259 live rows, 747 titles.
  The feed already shows one card per employer and title. The stored rows, and
  every public count, still count each link. Dedupe at the source (scraper).
- **#75 title scan — T6, scraper repo (Shivam):** (Decisions 3–8 and the Pile interface signed off 2026-12-13, with Decision 7 = NO.) Workday listings carry no role family on 8,077 of 13,758 live (59%) and a vector on 4,511 (33%); Meta's listings store a 975-character summary without the qualifications. Store full postings and find why Workday gets no family (checked 2026-12-12).
- **A mail app password sits in plain text in a local Claude config** (found 2026-12-01). Revoke
  it, make a new one, keep it only in that mail server's `.env`. Which account and the steps are in
  the agent's private memory, off this repo.
- **#59 golden digest go-live**: prod carries the first-email rule (`0aafb324`).
  Run the preview SQL in `ARCHITECTURE_GOLDEN_DIGEST.md` (status block), read the
  emails, approve; an agent then adds the schedule.
- **Finlatics API key rotation — deferred until real misuse** (Shivam,
  2026-10-14). Why, and the safe order, are in the agent's private memory:
  revoking first cuts the partner SSO door.
- Finlatics, optional: one user's SSO failed 2026-10-06 17:56 (`Server
  disconnected`, fixed `c9a0a047`); their auth account `b4203375…` exists with no
  seat, so their next SSO goes through the consent screen (safe, one extra step).
- `job_switch_plans` + `job_switch_plan_reviews` (0 rows, the retired monthly
  plan): untouched until #56 S5 has removed their code — then ask again (Shivam,
  2026-10-07: payments are core loop; drop nothing early).
- GitHub secrets `MYRO_SMOKE_EMAIL` / `_PASSWORD` / `_API_URL` — the phone render
  gate and `qa:mobile` in CI; until they exist the job warns and skips.
- Send (agent drafts): the 4 users hit by the CV-upload silent failures; one
  person stuck without a target by the five-city 422 (fixed `f3f0d0be`); after
  #56 S1+S3, the 5 Myrology opt-ins get the fixed page. Who: private memory.
- Yours or real? Five unmarked accounts (handles in private memory) — named ones
  get `is_test_account`.
- #56 §7: Razorpay webhook events, the live key on Vercel, reviewer name + email.
- **Scraper, company skills (your repo).** Company skill demand is now a daily
  snapshot in the database (`refresh_company_skill_demand`, 2026-10-29). The
  scraper's `write_company_skill_facts` path (runs only without `--source-only`)
  would be a second writer of `company_skill_profiles`; production never takes
  it. Remove it, then `refresh_company_skill_profiles` and
  `company_skill_run_facts` (26,996 July rows) can be dropped — destructive, your call.
- **Scraper, jobs with no `company_id`.** 1,464 rows (60 live; Amazon 26) come
  from an import path that does not go through `trusted_job_lifecycle`, so the
  same employer is split between an id and none, and those rows are never closed
  by a complete run. Which import writes them? Not filled on our side: that would
  put another source's listings inside a trusted run's close step.

## INTERN — his tasks, and what stays with Shivam (split 2026-12-12)

He pulls `main` daily, works on `intern/<topic>`, opens a PR; Shivam merges
(CLAUDE.md). He never pushes `main` or applies a migration, so his lane is work
that needs neither: the UI, walks on a real phone, and running Myro Supported.
If a task turns out to need a migration, a backend read path, an AI price, the
scraper or a production setting, he stops, writes what he found in the PR, and it
moves to Shivam's lane. **In this order:**

1. **#73 above the fold (1)**: its row in THE ORDER. Branch `intern/above-the-fold`.
2. **Myro Supported: the first startup openings** (2 · APPLY → Myro Supported).
   Each startup posts from its own recruiter account and reads its own
   applicants (Shivam, 2026-12-12).
   - [ ] Find startups that are hiring. For each, the founder's yes to post on
     Myro and take applications here, and that one test application from Myro
     will arrive first, to be marked Pass.
   - [ ] The founder signs up at www.himyro.com/recruiters with their own work
     address and posts the opening (on a call with him is fine): title;
     internship with stipend, or job with years from; city or remote; skills.
   - [ ] Shivam clears it at `/admin/internships` (the review email reaches ops).
   - [ ] Walk the seeker side on the first one with a test account (the QA
     account, or one Claude flags `is_test_account`), desktop and 375px: the
     Myro Supported band, "CV for this role", the years ask on a job that states
     years, Apply. The founder opens the applicant and marks Pass. Note which
     button leads on the hosted card (#62 R4, Shivam's call). Screenshots in a
     PR that writes the result here; a broken step becomes its own row with
     evidence.
   - [ ] Bring in the rest.
   Done when one startup's opening is live, the test application reached the
   founder and was marked Pass, and the founder has read a real applicant.
3. **Dead CSS: ~360 classes no code names (from 2026-12-11) — ✅ done 2026-12-12 (PR on `intern/dead-css`).** Re-scanned all 119 CSS files under `frontend/app`, `components`, and `mobile` (666 candidates across 41 files); proved and deleted 633 dead classes (1,152 rules removed, 28 compound selectors trimmed, 0 empty files) across 36 files while keeping 33 dynamic/contracted classes and all `--tm-*` design tokens. All six gates green; `/`, `/market`, and `/cv` verified visually unchanged at desktop (`1440×900`) and `375px`.
4. **Real-phone walks (were Shivam's):** #73 H5 One Home on a phone; #57 the
   front door, 15 minutes; the AUTHED QA CHECKLIST's phone checks U1–U3. Each
   ends in a pass written here or a new row with evidence.
5. **Free PDFs page**: build it once Marketing hands over the list (THE ORDER row).
6. **#67: closed listings on the Saved tab read "uncertain"** (found 11-28).
   Re-check on `/market` Saved; if it still happens, trace it and PR the fix.

**Shivam (Claude builds), everything else:** #60, #69–#72, #74, #73 H4c, the
internship pile (#73 (2)), #62 R6, #68, #56, #61, #63, #66 L8, #64, the Apply and
Matches → saved reads, `company_key` (below), and every item under SHIVAM.

## AGENT CHORES — approved, small

- Run the authed QA checklist.
- **Company names on read surfaces onto `company_key`** (CONTEXT → Company
  Identity). The directory, pulse, Company CV Thread and the Following-only
  filter still compare names folded for case and spacing; the resolver's key
  also ignores punctuation. 0 of 278 names disagree today, so nobody sees a
  difference yet. When it is built: pulse and directory keys move with
  `company_pulse.sort_key_for` in one release, since prod reads the snapshot keys.


## COMPANY OBLIGATIONS — off the working backlog

17. **Legal hardening — docs shipped 2026-06-02, counsel sign-off open.** Entity
    is Myro Career Intelligence Private Limited; Terms §07 (payments, XP, refunds),
    DPDP consent at signup, privacy §11 Grievance Redressal (24h ack / 15-day SLA)
    are live. Memory: `project_payment_legal_terms`. **Open — needs Shivam +
    counsel (placeholders live in code):** (a) lawyer review of both docs; (b) CIN
    → `[to be inserted]` in terms §08; (c) a named Grievance Officer, and confirm
    `grievance@himyro.com` exists and is monitored — the SLA is a public
    commitment; (d) full registered office address; (e) confirm Myro is not a
    Significant Data Fiduciary; (f) sign off the INR 5,000 liability cap; (g)
    Myrology refund mechanics vs the final price; (h) EU/UK in-scope check. Verify
    Vercel production `NEXT_PUBLIC_RAZORPAY_KEY_ID` is the `rzp_live_…` pair of the
    backend key. Add: DPDP — confirm the golden-list digest is a service message;
    GST invoicing for a ₹199 digital sale; a Terms §07 refund line for the Apply
    Pack.

## MYROLOGY — the second product line

Exempt from the cut rule, judged on its own revenue (Shivam: "our diamond
product"). Its checkout moves onto Settlement in #56; the stale ₹499 in the
opt-in prompt becomes the catalogue's ₹299. The ₹1,499 / ₹3,999 tiers wait for
the first paid sale. 5 real opt-ins; the 4 stuck ₹499 orders were Shivam's own.

---

## ⚠️ Entries rot in both directions — check before you build AND before you delete

Two failure modes, both already paid for here.

**Stale "not built".** The 2026-07-20 audit found 20 of 23 spot-checked commits
already in `main`, and `cv_weave.py`, `frontend/components/preparations/`,
`prep_brief.py` and `role_dedup.py` all shipped while the tracker said otherwise.
The 2026-10-19 prune found #49, #52 and #47 still written as open after they
shipped. Verify in code before building ([[feedback_verify_backlog_stale]]).

**Stale instructions to destroy something.** 3c told the next agent to drop four
indexes "that only serve the old deployed query". Measured 2026-09-15: all four
carry live scans. Acting on that line would have removed working indexes from the
biggest table on the instance whose capacity is #16's launch blocker. A tracker
line is a claim, not a work order — and the more destructive it is, the more it
owes you a measurement.
