# Skill evidence — a tag must be able to say why it exists

**Architecture spec #60. Written 2026-10-07 from a `/grill-me` with Shivam;
rewritten 2026-12-04 around Shivam's controlled-vocabulary decision. Built by
Claude, on `main`.**

> **VERIFY IN CODE before building.** Each slice is its own commit on `main`,
> six gates green. Every `job_skills` write is production (one database).

---

## 1 · The defect, measured

### 1a · Prod, 2026-10-03 → 07

- **"Transformation (Genetics)" sat on 2,637 jobs** — 2,217 live, across 101 role
  families — against 624 live for "Business Transformation".
- **It is ours.** 2,636 of the rows are `evidence_source = 'stage_a'`, written by
  `services/skill_floor.py` through `skill_extraction.extract_skills`.
- **It is a class, not a word.** 3,254 taxonomy skills carry a parenthetical
  qualifier; each has a bare form that can fire the same way.
- **Stage A is the platform's skill truth:** 644,615 of 746,646 `job_skills` rows
  (85%). Thirteen SQL functions read `job_skills`, and `skill_closeness`
  (ADR-0022) already learned the genetics skill as a neighbour of Scrum.

### 1b · The card that reads "0 of 8 skills", 2026-12-04

Zinnov, "Engagement Manager - Services & PE" (job `4314128009`): the AI judge
says 4.2/5 Apply; the card says the person has 0 of 8 skills. Stage A **found**
38 skills in the posting and kept 12 — the wrong 12:

> International (SEO Software) · Verbal Communication Skills · Organizational
> Development · **Transformation (Genetics)** · **Automotive Manufacturing** ·
> Training And Development · Expectation Management · Communication Process ·
> Management Consulting · Business Development · Independent Thinking ·
> Business Decisions

Dropped: **Private Equity, Due Diligence, Merger Integration**, Pricing
Strategies, Risk Management, Data Analysis, Secondary Research. Five mechanisms:

| # | Mechanism | Where | Evidence |
|---|---|---|---|
| M1 | **Ranked by name length.** Each zone sorted by `-len(taxonomy_key)`, top 12 kept. "Verbal Communication Skills" (27 chars) beat "Private Equity" (14). | `extract_skills`, the final sort | Zinnov above |
| M2 | **Bare-form collisions.** "Transformation" → Transformation (Genetics); "International" → International (SEO Software). Case is not enough: headings and sentence starts capitalise ordinary words. | `_bare_form_present` | "Transformation" is written lowercase 75% of the time in job posts, "International" 58%, "Tracking" 91% — Python 2%, Java 1%, SQL 1% (8,699-job sample) |
| M3 | **Comma erasure.** `_NON_WORD` turned `,` into a space, so "TMT, Automotive, Manufacturing, Telecom" read as the full name "Automotive Manufacturing". | `prepare_text` | Zinnov above |
| M4 | **Generic skills outrank specific ones.** "Communication" is in 37% of jobs at a near-equal rate in every function; it passes any gate, so only a rule about evidence can hold it back. | ranking | 8,699-job sample |
| M5 | **One-line postings have no zones.** 79% of live descriptions have no line break (the scraper flattens the page). Zones were read line by line, so one "qualifications" made every skill a must-have and one "advantage" made every skill preferred. Zinnov: all 38 skills "preferred". | `_zone_blocks` | 6,830 of 8,699 sampled live jobs |

The right skills were found and then thrown away. A matching rule that reads
the whole 35,108-skill taxonomy with no idea what kind of job it is reading
will keep finding the wrong ones.

## 2 · Root cause — four whys

1. **Why a genetics tag on a consulting job?** A bare word matched, and nothing
   asked whether a consulting job hires genetics.
2. **Why did the right tags lose?** The rank was name length, not evidence; and
   on four jobs in five, the zone reader could not see a requirements section.
3. **Why did it grow unseen for months?** Nothing measures tag quality; a human
   happened to read one person's prep plan, then one person's card.
4. **Why did it spread?** A one-word guess is stored exactly like a full-name
   match, so every reader trusts both equally — and the closeness graph learned it.

## 3 · The gate (Brooks)

| | |
|---|---|
| **Scarce resource** | A person's trust in a skill Myro shows them — wrong tags reaching what people see. |
| **Owner of what a tag means** | The Skill Floor — `skill_floor.py`, the one writer of `job_skills`. Readers never re-judge a tag. |
| **Nearest exemplar** | The CV side, 2026-09-25: `cv_skill_evidence` made the evidence rule the precondition of the write. This is that move for jobs. Kept as is: longest-name suppression, the case rule, the lease drain, `match_quality.py`. |
| **Not for** | An LLM tagger (that is Stage B) · new taxonomy · role-family buckets (ADR-0022) · showing receipts to users (later, Shivam's call) |

## 4 · The decisions

### A · A bare word must be a proper noun in practice (replaces "same-domain support")

The 2026-10 rule kept a bare-form tag when the job carried another skill of the
same `l1_domain`. Zinnov breaks it: Secondary Research (Science and Research)
"supports" Transformation (Genetics), and Consumer Behaviour (Marketing)
"supports" International (SEO Software). It also cost Python 2.1% of its tags.

The corpus already knows which bare words are ordinary English: how often each
is written in lowercase. **A single-word bare form is not used when job posts
write it lowercase ≥25% of the time** (min. 5 occurrences). Proper nouns sit at
0–10% (Python, Java, SQL, Docker, Tableau, Snowflake); ordinary words at 50–93%
(Transformation, International, Tracking, Track, Scale, Source, Troubleshooting).
Multi-word bare forms ("Infrastructure as Code", "Record to Report") are
specific phrases and keep matching as before. The list is generated from the
live corpus by `backend/scripts/skill_gate_draft.py` and committed; anchors lose
nothing to it.

### B · One rule for "which forms of a skill name count" — CV and job alike

`_skill_terms` (`skill_extraction.py`) and `cv_skill_evidence._skill_names` are
two definitions of the same thing. Unchanged from 2026-10; still open (§5 S6).

### C · Forward only — old tags are not cleaned (Shivam, 2026-12-04)

> "For the old tags, let's not worry much about it. We are only going to look
> forward." — Shivam

Every job tagged from the day this ships is tagged by the new rule. Rows already
written stay until their listing closes. **No re-floor, no self-replacement, no
`skill_floor_version` column** — the 2026-10 slice S2 is withdrawn. This is the
forward pass (CLAUDE.md): a sweep may finish work a user started, never start
work they did not, and re-tagging 66k jobs nobody asked about is a backfill.

### D · The receipt — recomputed, never stored

`explain_tags(role_name, job_description, *, industry)` returns a `TagReceipt`
for every skill the text names: how it matched (`name` / `bare`), the words that
fired, its zone, whether it is in the title, how often it occurs, whether it is
generic, and the **verdict** — `kept`, `ambiguous_word`, `outside_gate`,
`generic` or `over_limit`. `extract_skills` is the kept receipts and nothing
else, so the explanation and the tags can never disagree. `FLOOR_VERSION = 2`
rides on every receipt.

### E · Measure without labelling — automatic before / after

`backend/scripts/skill_tag_audit.py`, read-only: run the old and the new rule
over every live job, write a report **to a file** (never the database) — tags
added and removed per skill, verdict counts. Invariants:

- **Anchors lose ≤3% to the rules that judge a tag true** (boilerplate,
  ordinary word, outside the job's domains, generic): Python, Java, SQL, Excel,
  JavaScript, AWS. "Before" is the ref's whole `backend/app` tree, run in its
  own process, never one old file beside today's modules.
- **Known-bad lose ≥70%**: Transformation (Genetics), Tracking (Commercial
  Airline Flight), Scheme (Programming Language), International (SEO Software),
  Automotive Manufacturing on non-automotive jobs.

The 2026-10 wording was "anchors keep ≥97%". It assumed the old ranking: names
were ranked by length, and every anchor has a long parenthesised name, so the
cap never touched them. Under I an anchor can be outranked inside the 12-per-
zone cap by skills with stronger evidence (a Java posting naming Java ×11 and
Angular ×8 keeps both over JavaScript ×1). That is ranking, not truth; the audit
reports it as its own number, beside the share kept.

`match_quality.py` reads stored tags, so under C it moves only as new jobs land.

### F · Catch the next one early

Fixtures in CI (`tests/test_skill_extraction.py`), one per incident: the Zinnov
sentence keeps Private Equity and Due Diligence and loses Genetics, SEO Software
and Automotive Manufacturing; a genetics lab still gets its genetics skill;
Python survives at a bank. The skill-spread Notice belt (ADR-0021) stays open.

### G · A controlled vocabulary per job (Shivam, 2026-12-04)

A job may carry a skill only from the **Lightcast L1 domains** (`skills.l1_domain`,
31 values) allowed for **the job's industry ∪ the job's role function**:

- **Industry** is `jobs.industry` (48 values; BFSI 37.5%, IT Services 31%,
  Consulting 10.6%). `companies.industry` is empty (0 of 354) and is not used.
- **Function** is read from the job title by `skill_gate.function_for_title`,
  in the same 15-value vocabulary as `jobs.role_domain`. `role_domain` itself is
  not usable: the enrichment model writes it *after* Stage A runs, and it is
  missing on 25% of live jobs. Industry alone is wrong — a bank hires engineers,
  so Python must survive at BFSI; the function brings it.
- **At L1, not L2,** so the table is readable on one page. Each row lists the
  L1 domains that industry (or function) hires for, neighbours included.
- **Drafted from data, approved by Shivam before it gates anything.** The draft
  (`backend/scripts/skill_gate_draft.py`) counts, per industry and per function,
  the share of jobs naming a specific skill of each L1 with strong evidence
  (title, requirements, or named twice). A domain at ≥5% is allowed. Every row
  also allows office tools (Excel is "Administration"), Business and IT. A cell
  that crosses 5% only through boilerplate is struck: "individuals with
  **disabilities**" in EEO lines put Health Care on 27% of Semiconductors jobs.
  An industry with under 150 jobs borrows its parents' rows ("Logistics
  Technology" ← Shipping & Logistics ∪ Technology).
- **Generic skills are not gated by domain** — H governs them.
- **The vocabulary is one committed file**, `app/services/skill_gate_vocab.json`
  — the two tables, the generic list, the ordinary words and each skill's
  prevalence — regenerated by the draft script, never edited by hand.
  **Shivam approved the tables as drafted on 2026-12-04**
  ([review page](https://claude.ai/artifact/BPTmoiXXR7UsZycvUB5gXi)); a change
  to a row is his call again, checked first with `skill_tag_audit.py --vocab`.
- **The drain reads the industry with the text**: `claim_skill_floor_lease`
  returns `jobs.industry` (migration `20261204130000`), and the extension
  preview, the import and Stage B read it the same way.

**A job with no industry is a bug, not a case** (Shivam: "Zinnov's industry
should be known"). 641 live jobs say "unknown": 5 extension imports, where
`job_importer.py` and `internships.py` hard-coded the word, and 636 scraped jobs
from 39 companies with no known industry anywhere (Brillio 163, AHEAD 55,
LinkedIn 45, HighRadius 41, Beghou 38, Sarvam AI 35, NETGEAR 31, Zinnov 27, …) —
handed to the scraper, which owns `jobs.industry`. Imports and internships take
the company's industry from its other jobs. **A job that still arrives without
one is gated by its role alone** (Shivam, 2026-12-04), and every drain logs
`metric skill_floor.no_industry` at WARNING so the gap stays visible daily.

### H · A generic skill must earn its place (Shivam, 2026-12-04)

> "Generic skills should not be passed until that is the only thing that needs
> to be passed. Otherwise, it needs to appear in title and requirements." — Shivam

**Generic** is two things, both from data: every skill in Lightcast's own
soft-skill domain, "Physical and Inherent Abilities" (Leadership, Curiosity,
Accountability, Planning, Problem Solving — 270 skills), and any skill named by
≥1% of live jobs at a near-equal rate in every role function (highest function
share ÷ lowest ≤ 12: Communication, Collaboration, Management, Operations,
Presentations, Teamwork). `skills.skill_kind` cannot be the flag (it calls
"Communication Process" hard), and our taxonomy file carries no Lightcast
Common/Specialized type. A generic skill is kept only when it is in the title
or the requirements (either, Shivam), or when the job names no specific skill.

### I · Rank by evidence, not by name length

Within a zone: named in the title, then the zone it sits in, then how often it
is named (up to three), then specific before generic. A bare form that passed A
is a proper noun and counts as fully as a full name. Ties go to the skill more
live jobs ask for — the one more CVs carry. Name length decides only which of
two overlapping names owns the words. The cap stays 12 per zone.

### J · Boundaries and segments

`,` `;` `|` and bullets are hard phrase boundaries on the text and the taxonomy
names alike (the three names containing a comma still match their own text);
`/` is not (CI/CD, TCP/IP). The description is read as segments — its lines,
each cut at sentence ends — and a heading opens a section where a flattened
page leaves it: at the start of a segment. "Preferred" / "a plus" / "an added
advantage" make a sentence optional wherever it sits; "advantage" alone no
longer does ("taking advantage of" made a whole posting optional).

### K · Uniform architecture: one reader per question (Shivam, 2026-12-05)

> "Our ontologies, our data set is very very sorted and fixed … reduce the
> amount of mixes or disagreements that we have in our system. Any disagreement
> should be immediately flagged." — Shivam

An `/improve-codebase-architecture` pass on this work found three places where
one question had two answers or one rule lived in two files. All three are now
one module with one interface:

| Question | Before | Now |
|---|---|---|
| Which parts of a posting are about the job? | Section regexes buried in the taxonomy matcher; no notion of the employer's own text | `posting_sections.read_posting` — requirements / preferred / role / company, tested as text in, kinds out (S4b) |
| Is this named skill a tag, and why not? | Verdict order in `explain_tags`, four one-line checks in `skill_gate` | `skill_gate.judge(candidates, title, industry, limit)` — every verdict, ranked and capped |
| What kind of role is this title? | Stage A's 15 function regexes *and* `job_eligibility`'s 4 band regexes | `role_function.for_title`; a Job Career Band is the band of the function. Agreement with the scraper's stored band: 58% → 90.5% |

And the places Myro holds one job fact twice are counted daily and flagged as
Notices (`disagreement:<fact>`, CONTEXT.md **Disagreement**), never averaged:
the scraper's band vs the role-function band, the enrichment model's
`role_domain` vs the role function, a band the SQL feed cannot see, a missing
industry. Stage A stores `jobs.role_function` (forward pass) so the count is one
indexed query.

Found on the way and fixed: equal-length overlapping names were tried in
set-iteration order, which Python seeds per process — one posting could get
different tags on different workers. Candidates now have a total order.

## 5 · Work, in order

| # | Slice | Done when | Now |
|---|---|---|---|
| S0 | E · `skill_tag_audit.py` over every live job | Report written; numbers in BACKLOG | On `main` 12-04 |
| S1 | J + I + A + D · boundaries, segments, evidence rank, ordinary-word list, `explain_tags` | Zinnov fixture: Genetics, SEO Software, Automotive Manufacturing gone; anchors lose ≤3% to rules | On `main` 12-04 |
| S2 | H · the generic rule | Shivam's AND/OR answer in code | On `main` 12-04: title or requirements, either (Shivam) |
| S3 | G · the industry ∪ function gate | Table approved by Shivam; known-bad ≥70% gone | On `main` 12-04, table approved as drafted |
| S4 | G · imports and internships read the company's industry | No new "unknown" from this repo for a known company | On `main` 12-04 |
| S4b | Boilerplate is not evidence: company About-us text and "Requisition ID" lines | Broad words ("Consulting" on an Accenture developer job) stop taking cap slots | On `main` 12-05: 47,176 hits now `boilerplate` (Revenue Growth 5,135 jobs, Consulting 5,022, Requisition 2,943); Python lost on 8 of 5,655 |
| K | One reader per question; disagreements flagged | Posting Sections, Skill Gate `judge`, Role Function; `disagreement:*` Notices | On `main` 12-05. Open: the SQL feed still reads only the stored band (`career_band_unstored` counts it); a Design & Creative row of its own (it borrows Product Management's) and a Policy & Social Impact row, for Shivam |
| S5 | F · skill-spread Notice belt | A synthetic spike fires it; normal days stay silent | Open |
| S6 | B · one name-forms rule for CV and job | Both gates call it | Open |

## 6 · How we will know it worked

New jobs' cards stop reading "0 of N" beside a strong judge score for the
reason Zinnov did; Transformation (Genetics) stops appearing on new business
jobs; anchors lose ≤3% to the rules; the receipts say why every kept tag exists.

**Audit, 2026-12-05, all 66,351 live jobs, everything on** (before = `7ff69f02`,
the rule as it stood before #60, run from that ref's own tree): PASS. Tags per
job 8.2 → 8.6. Anchors lose at most 0.17% to the rules (JavaScript; Python
0.14%, SQL 0.03%, Excel 0); still in their zone's top 12: Python 98.0%, Excel
97.7%, SQL 96.8%, Java 92.0%, JavaScript 84.6%, AWS 62.4% (of 109). Removed:
Transformation (Genetics) 100% of 2,786 jobs, International (SEO Software) 100%
of 1,417, Tracking 100% of 398, Scheme 100% of 78, Automotive Manufacturing 91%
of 22 outside automotive. Not kept, by verdict: past the cap 107,802 · generic
85,796 · boilerplate 47,176 · outside the job's domains 40,036 · ordinary word
14,082.

## 7 · Decided with Shivam, 2026-12-04

1. **The L1 table** (G) — approved as drafted.
2. **"Title and requirements"** (H) — either one.
3. **A job that arrives without an industry** (G) — its role alone decides;
   counted on every drain. The scraper owes industries for 39 companies.
