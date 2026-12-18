# The hunt challenge: a day counter that brings a job-seeker back every day

**Architecture spec, committed at Shivam's yes 2026-12-18; open decisions in §16 gate its slices. Written 2026-12-18 by
Claude from a code walk and prod reads, from Shivam's idea of the same day.**
Spec only. Nothing here is built.

> **VERIFY IN CODE before building.** Facts below were read on `main` at
> `fe0fa1d1` and on prod on 2026-12-18. Each slice is its own commit, six gates
> green, `git add` only your own files. The migration is applied before the code
> that reads it, then `NOTIFY pgrst, 'reload schema';`.
>
> **Gate H0 comes first.** The founder's run does not start, and no slice past
> H2 ships, until the CV-quality fixes from the 2026-12-18 review are on `main`:
> tailoring that moves evidence and not just words, no invented job titles, no
> overclaims. A daily coach that sends people to a CV that lies makes the lie
> faster.

---

## 0 · What it is

A person says "I'm starting my job search seriously". Myro starts a day counter
for them. Every day, at an hour they pick, Myro tells them three things: which
day of the hunt it is, what moved since yesterday, and the one next step. It
keeps doing that until the offer.

**Why it survives the cut rule.** It brings a user back for the next pass, and
every brief ends on one step of the loop: tailor, apply, prepare. It is not a
new product. It is a cadence and a header on the one email Myro already owns,
plus one table.

**Shivam is user #1.** The launch story is "I used Myro for my own search and it
took N days". His condition is that the machine must work on him before anyone
else hears about it. §9 says what his run has to prove.

---

## 1 · Evidence (prod, 2026-12-18, Myro's own accounts excluded)

| Fact | Number | Source |
|---|---:|---|
| Real people active in the last 30 days | 82 | `user_profiles.last_active_at` |
| ... who also have a CV and a direction | **42** (11 in the last 7 days) | `cv_versions` `baseline_upload` + `target_role_titles` |
| People with a tailor or apply step in 30 days | 17 | `core_loop_events` (`card_tailor`, `editor_opened`, `mentor_opened`, `weave_ran`, `downloaded`, `apply_asked`, `applied`, …) |
| People who said Yes (applied) in 30 days | **1** | `job_applications.applied_at` |
| North star, ever | 2 people, 2 applications | CLAUDE.md, `scripts/loop_reach.py` |
| People ever at `interviewing` or `offer` | 1 | `job_applications.status` |
| Offers ever recorded | 0 | `status = 'offer'`, `user_profiles.first_offer_at` |
| Digest emails ever sent | **0** | `user_notifications` `kind = 'golden_digest'`; no `golden-digest` row in `cron.job` |
| Golden-list members active in 30 days | 0 of 4 | `golden_list_since` |
| Web push or app push | **none** | `frontend/public/sw.js` has no `push` handler; FCM is "out of scope" in `ARCHITECTURE_APK.md`; Play Store (G1) parked |

What follows from it:

1. **Myro has never reached anyone outside the app.** The digest (#59) is built
   and has never sent. The brief would be the first email of its kind that
   anyone receives. Its first send is also the digest's S4 approval.
2. **The founder account is flagged `is_test_account`.** That flag does two
   things that break this run: `llm_spender` never lets OpenRouter bill it, so
   tailoring falls to the free fallback models, and `golden_digest`'s
   `members()` skips it. As it stood, his run would have tested a product no
   user gets. Decision D1, decided and applied the same day (§16).
3. **After "applied", Myro sees almost nothing.** One real person has ever
   moved a job past `applied` to a reply. Callbacks and interviews have to be
   reported by the person, and the brief is the moment to ask.
4. **Lists do not move while a person is away.** ADR-0027 (amended) stopped
   `/users/me` from starting judge runs, and drains spend only while the person
   is present (`services/presence.py`, Shivam 2026-10-14). For a hunter who is
   away, "new jobs worth applying to since yesterday" will usually be empty.
   Decision D4.
5. **Nagging without a step has already failed here.** The age-based attention
   nag sent 326 times and produced 0 tailors, 0 applies and 0 removals
   (`collections/resolve.py` `_needs_user` docstring). The brief carries one
   step, and it stops itself when nobody reads it (§6).

---

## 2 · What it reuses as it is

Each row is the one owner of its answer today. A slice that writes a second one
is wrong even if its tests pass.

| Need | The one owner, reused unchanged | Notes |
|---|---|---|
| The outside channel | `services/golden_digest.py`: `Mailer` (Resend), `DigestStore`, the claim row on `user_notifications` (unique `(user_id, kind, source_id)`), HMAC unsubscribe, `/unsubscribe`, `POST /internal/golden-digest/send` | The brief is a cadence and a header inside this module. No second mailer, notification kind or unsubscribe. |
| Jobs worth applying to | `DigestStore.listed`, `new_worth`, `offered`, `unfinished` | Already read through Verdict Currency (#55 S1) and Admission. `published_list.SHOW_FLOOR = 3.5` is the same line as the north star. |
| A job's stage | `collections/resolve.py` `_stage` (found · saved · tailored · applied) | The next step reads it. It never derives a stage itself. |
| The Yes and the north star | `application_yes.move` / `say_yes` (`applied_at`), `apply_filing.QUALIFIED_SCORE = 3.5`, `loop_reach._qualified_yeses` | A hunt counts the same thing the north star counts, cut at `started_at`. |
| An unrated Yes | `forward_pass.judge_unrated_yeses` on `/users/me` | Already runs. A Yes the judge has not rated waits for it. |
| The CV that went out | `cv_of_record.record_on_apply` → `cv_application_attempts` | The founder test in §9 reads it. |
| Replies and offers | `PUT /jobs/applications/{job_id}` (`routers/jobs/apply.py`) stamps `response_at`, `offer_received_at`, `closed_at`; `repo.mark_first_offer_if_unset` | The callback and interview milestones are reported through this writer. |
| When to follow up | `job_path.milestones.select_follow_up_playbook` (`no_response` at 7 days, `abandoned` at 21, `interview`, `offer`, `rejection`) | Rung 6 of the next step. |
| Where to prepare | `frontend/lib/prep-href.ts` `prepHref({ jobId })` → `/preparations/{job}` (#67) | Rung 1 of the next step. |
| An Apply click with no answer | `job_apply_intents.answered_at` + `ApplyCapturePrompt` | Rung 2 of the next step. |
| "Did a person actually change this CV?" | R0 (#62), on `main`: a job's `cv_versions` row is written only by a person's change, not by opening the page | So a job CV row now means a real edit. |
| Loop telemetry | `core_loop.record_step` → `core_loop_events` (`weave_ran`, `review_done`, `downloaded`, `applied`) | `core_loop.py` and `apply_filing.py` need no change. |
| Forward-pass shape | `services/forward_pass.py`: claim, cheap check, enqueue | §3: no pass is needed, because nobody is enrolled backwards. |

**Missing today, so this spec adds it:**

- Hunt state: no table or column holds a start, a send hour, a target date or an
  end. One new table (§4).
- A per-person send time or timezone: none exists. It lives on the hunt row.
- A callback stage the API accepts. The DB `job_applications_status_check`
  already allows `screening` and `final_round`, but `schemas/jobs.py`
  `APPLICATION_STATUSES` refuses both with a 400. Open them (slice H4); no
  migration.
- Push, on web or the APK. Not built here (D9).

---

## 3 · Start event: an opt-in, never a backfill

- **One door: the `/market` header** (One Home, the page the cohort walks). A
  `Start my hunt` control opens a sheet with two inputs: the brief hour (presets
  5 am, 8 am, 5 pm, 9 pm, or any hour, in IST) and an optional target date. One
  button: `Start`.
- Start writes one `job_hunts` row with `started_at = now()`. **Day 1 is the
  IST calendar date of `started_at`.**
- **Nobody is enrolled backwards.** No migration, script, sweep or golden-list
  stamp creates a hunt. Golden-list members are not enrolled. Every milestone
  counts only facts dated on or after `started_at`. Applications from before the
  start show in the record as "before the hunt" and do not count. This is the
  forward pass in its plainest form: the hunt begins when the person says so,
  and Myro does no work for anyone who has not.
- **During the founder run, only golden-list members see the door**
  (`golden_list_since is not null`, an existing column), and Shivam's account is
  stamped. That is the gate, not a new flag. The door opens to everyone eligible
  once the founder gate in §9 passes (D3).
- **Repeat.** An ended hunt stays as history. `Start my hunt` after an end opens
  a new row: the goal's last word.
- After start, the control becomes a `Day 12` chip in the same header. Tapping
  it opens the same sheet with `Pause` and `End`. The chip says the day and
  nothing else (design over words).

---

## 4 · Data (one migration, additive)

```sql
create table public.job_hunts (
  id           bigint generated always as identity primary key,
  user_id      uuid not null,            -- same reference as user_notifications.user_id
  started_at   timestamptz not null default now(),
  tz           text not null default 'Asia/Kolkata',
  brief_hour   smallint not null check (brief_hour between 0 and 23),
  target_date  date,
  state        text not null default 'active'
               check (state in ('active', 'paused', 'ended')),
  paused_at    timestamptz,
  ended_at     timestamptz,
  end_reason   text check (end_reason in ('offer_accepted', 'quit')),
  offer_job_id text,                     -- the job the hunt ended on, when it ended on an offer
  created_at   timestamptz not null default now()
);
create unique index job_hunts_one_open on public.job_hunts (user_id) where state <> 'ended';
create index job_hunts_due on public.job_hunts (brief_hour) where state = 'active';
-- RLS: a person reads and writes only their own rows; the sender uses the service client.
```

**Milestones are not stored.** Each one is read from rows Myro already writes
(§5). The rows are the record, so there is nothing to drift out of step. The one
fact Myro has nowhere today, an accepted offer, is stored as the hunt's own end
(`end_reason`, `offer_job_id`).

If D2 decides that a pause freezes the count, add `paused_days integer not null
default 0` in the same migration. Under the recommended answer it is not needed.

---

## 5 · The count and the milestones

### The count

- **Count up, always.** Day N = (today in `tz`) − (date of `started_at` in `tz`)
  + 1. A brief sent at 23:30 IST names the IST day, never the UTC one.
- **Countdown only beside it, and only when the person set a target date:**
  `Day 12 · 48 days to 1 Mar`. Once the date passes, the countdown is dropped and
  the next brief offers to set a new date once.
- Calendar days. A pause stops the emails, not the count (D2).

### The milestones: how each is detected

Every read is cut at `job_hunts.started_at` and narrowed to the person.

| # | Milestone | Detected from | Who records it |
|---|---|---|---|
| M1 | **First tailored CV** | First `cv_versions` row with `job_id is not null`, `kind <> 'baseline_upload'`, `created_at >= started_at`. Since R0 a row means a person changed something; a `weave_ran` or `review_done` step for the same job says the product did the tailoring. | Myro sees it |
| M2 | **First qualified application** (the north star) | First `job_applications.applied_at >= started_at` where `user_job_matches.overall_score >= 3.5` for that person and job: the `_qualified_yeses` rule. An unrated Yes counts once the judge rates it. | Myro sees the Yes once the person says it ("Did you submit?", the tracker, the extension) |
| M3 | **First callback** | First hunt-era application to reach `screening`, or to go straight to `interviewing`, `final_round` or `offer`. `response_at` is stamped by the existing writer. | **The person reports it.** Myro cannot read their phone or inbox. |
| M4 | **First interview** | First hunt-era application at `interviewing` or `final_round`. | The person reports it. |
| M5 | **Offer received** | First hunt-era `offer_received_at` (status `offer`). Read the application row, not `user_profiles.first_offer_at`, which is once per lifetime, not per hunt. | The person reports it. |
| M6 | **Offer accepted** | `job_hunts.end_reason = 'offer_accepted'`. | The person, from the brief or the chip. |

**How the person reports M3–M6.** Two doors, both existing writers:

1. **The brief's one question.** When a hunt-era application has waited 7 days
   or more with no reply, the brief asks about one of them: `Heard from Deloitte?
   (applied 9 days ago)`. The link is `/collections?jobId=…&ask=heard`, which
   opens that row's stage control on the signed-in page. The person picks
   `Recruiter call` (screening), `Interview`, `Rejected`, `Offer` or `Not yet`.
   The write is `PUT /jobs/applications/{job_id}`. One question a day at most,
   oldest first, never the same job twice in 7 days (read back from the sent
   bodies, the way `offered` already works).
2. **The tracker**, where a person already moves stages.

The question links to a signed-in page and writes nothing itself. A link that
wrote on GET would be "answered" by the mail scanners that open every link in an
email.

---

## 6 · The daily brief

### Channel and time

- **Email first, plus the bell.** The brief is the digest's email and the same
  `user_notifications` row. Push does not exist (§1); WhatsApp is D9.
- **At the hunter's hour.** The go-live SQL in `ARCHITECTURE_GOLDEN_DIGEST.md`
  runs **hourly** instead of daily, at :30 UTC (the top of each IST hour). Each
  run, `send_due` takes the active hunts whose `brief_hour` is the current hour
  in their `tz`. Non-hunter digest members keep their 3-day cadence on the 09:00
  IST run. One route, one schedule.
- **One email a day, never two.** A hunter gets the brief in place of the
  digest. The day key that already exists (`source_id = 'golden_digest:YYYY-MM-DD'`,
  `kind = 'golden_digest'`) refuses a second email that day, so a hunter who is
  also on the golden list or in the callback cohort cannot get both.
- **Hunters only until the digest is approved on its own** (D10). Turning on the
  hourly schedule must not also start the 3-day digest to the callback cohort
  (#62 R5). The route takes a `hunters_only` body flag until Shivam approves the
  digest preview. When that happens, set `CALLBACK_SINCE` to the go-live date as
  #62 R5 already says.

### What it says

Plain text, phone first, the house rules from #59 §7. One example:

```
Subject: Day 12 · Apply with the CV you tailored for Deloitte

Day 12 of your hunt · 48 days to 1 Mar

Since yesterday:
· First callback: Siemens, Day 11
· 3 new jobs worth applying to
· 1 saved job closed (KPMG, Strategy Manager)

Today, one step:
Apply with the CV you tailored for Strategy Manager at Deloitte
https://www.himyro.com/collections?jobId=…&utm_source=hunt_brief

Heard from EY? You applied 9 days ago.
https://www.himyro.com/collections?jobId=…&ask=heard&utm_source=hunt_brief

So far: 4 CVs tailored · 3 sent · 1 callback · 0 interviews

Pause: …   End the hunt: …   Stop these emails: …
```

- **Subject:** `Day N ·` plus the step.
- **Since yesterday** (since the last brief, or `started_at` for the first):
  any milestone reached first; new jobs worth applying to (`new_worth` minus
  `offered`); the person's own stage moves (`job_applications.last_stage_changed_at`);
  CVs tailored; saved or tailored jobs whose listing closed (`listing_time.verdict`).
  When nothing moved, one line says so.
- **Today, one step:** §7. Always exactly one.
- **The question:** §5. At most one.
- **So far:** M1–M4 counts since the start. "Sent" means qualified (≥ 3.5) Yeses.
- **Footer:** pause and end open the chip's sheet (signed in); stop-these-emails
  is the existing one-click unsubscribe. Unsubscribing stops the email, not the
  hunt: the chip keeps counting.
- Every link carries `utm_source=hunt_brief`.
- **Spend: 0 judge calls** by default. It reads what exists. The only cost is
  the email (check the Resend plan's daily cap before the door opens to all).

### It stops itself

When 7 briefs in a row are followed by no visit (`last_active_at` not after any
of them), the hunt moves to `paused` and one last email says so, with `Resume`.
The count keeps going. This protects the person's inbox and Myro's sender
reputation, and it is the lesson of the 326 nags that moved nobody.

---

## 7 · The next step: one, read from the loop's own state

A pure function, `services/hunt.py` `next_step(facts) -> Step`, over facts
already loaded for the brief. No model call. First rung that matches wins.
Within a rung: highest judge score, then oldest.

| Rung | When | The step | Link |
|---|---|---|---|
| 1 | A hunt-era application at `screening`, `interviewing` or `final_round`, moved in the last 21 days | Prepare for {company} | `prepHref({ jobId })` → `/preparations/{job}` |
| 2 | A `job_apply_intents` row with `answered_at is null` | Did you send {company}? | `/collections?jobId=…` (`ApplyCapturePrompt` records the Yes) |
| 3 | Stage `tailored`, no Yes, listing open, judge ≥ 3.5 (`DigestStore.unfinished`) | Apply with the CV you tailored for {role} at {company} | `/collections?jobId=…` |
| 4 | Stage `saved`, judge ≥ 3.5, listing open | Tailor your CV for {role} at {company} | `/cv?jobId=…` |
| 5 | The best current card on the list (`listed`, Verdict Currency `current`, ≥ 3.5), not offered in the last 7 briefs | Tailor your CV for {role} at {company} | `/cv?jobId=…` |
| 6 | `select_follow_up_playbook` returns `no_response` for a hunt-era application | Follow up with {company} | `/collections?jobId=…` |
| 7 | Nothing above | Run Myro Search (no CV: upload it; no direction: set it) | `/market` (the user-pulled search, ADR-0027) |

Rung 1 leads because a live interview is worth more than any new application.
Rungs 2 and 3 are one click from the north star. Rung 7 is the only step that
starts a judge run, and the person starts it.

**Whether the step was taken** is measurable without click tracking: the step's
own row appears within 24 hours of the brief (a `cv_versions` row for the named
job, an `applied_at`, a prep `room_opened`). That is the brief's success number.

---

## 8 · End states

| State | How it starts | What happens |
|---|---|---|
| **Offer received** | M5 | A milestone, not the end. The next brief leads with it and asks once: `Accepted in writing?` The hunt goes on until it is. |
| **Offer accepted in writing** (the finish line, D5) | The person says so, from the brief or the chip | `state = 'ended'`, `end_reason = 'offer_accepted'`, `offer_job_id`, `ended_at`. The count stops. Myro says goodbye (§13): one last email with the record (Day N and the day each milestone was reached), every CV to download, and the way out. |
| **Pause** | The chip, the footer, or 7 unread briefs (§6) | `state = 'paused'`. No briefs. The chip reads `Paused · Day 12` and the count goes on. `Resume` sets `active`. |
| **Quit** | `End` on the chip | `state = 'ended'`, `end_reason = 'quit'`. The record stays. A later start is a new hunt. |

**Decided (Shivam, 2026-12-18): the finish line is the offer accepted in
writing.** That is where a person has a job. A received offer is M5; the joining
day sits behind a notice period and says nothing about Myro.

---

## 9 · The founder story: what Shivam's own run must prove

### Before Day 1

1. **H0 is on `main`:** the CV-quality fixes from the 2026-12-18 review.
2. **The founder account runs on the real lane** (D1). The tailor uses the
   models a user gets, and the sender includes the account.
3. **The hunt is started by his own click on the door.** No SQL seed.
   `started_at` is the story's Day 1.

### What counts as one application in the story

All five must hold. Myro can check the first four in SQL; the fifth is his word.

1. A Yes (`applied_at`) on or after `started_at`, on a job the judge rated ≥ 3.5
   for him.
2. The CV of record for that Yes (`cv_application_attempts`) is the job's own
   Myro CV (`cv_versions.job_id` = that job, not a baseline), written after
   `started_at`.
3. The product tailored it: a `weave_ran` or `review_done` step, or a gap
   Accept, for that job.
4. The PDF came out of Myro: a `downloaded` step for that job.
5. No CV for that job was built outside the product: not in a Claude Code
   session, not in a Gemini script, not by hand.

An application that misses any of these is still part of his search. It is not
part of the story, and the number N does not lean on it.

### The pass bar before any launch (numbers are D8)

- At least **10 applications** that meet all five.
- The brief delivered on at least **90% of run days**, no double sends, no wrong
  day number.
- The step taken within 24 hours on at least **half of the briefs** (§7).
- **Zero invented facts** on any CV that counts. He reads each one before
  sending; any invented fact fails the bar and is a bug report against H0.
- At least **one callback**, as evidence that the CVs work.
- "It took N days" is claimed only when an offer is accepted in writing (D5).

The story's numbers come from one read-only script, `scripts/hunt_record.py
<user_id>`: Day N, CVs tailored, applications that count, callbacks,
interviews, offer, and the day each was reached.

---

## 10 · The reach number

- **The door** is on `/market`, signed in. Eligible today: **42 people** active
  in 30 days with a CV and a direction, **11** in the last 7 days.
- **During the founder run** the door shows to golden-list members only: 4
  members, 0 of them active in 30 days, plus the founder. **Reach = 1.** That is
  on purpose: the run is the test.
- **The brief** reaches active hunters only. Day-1 reach is 1.
- **The number to watch once the door opens:** qualified applications per
  hunter-week, against today's baseline of 1 Yes in 30 days across those 42
  people. Add the row to `docs/FEATURE_LOOP_REGISTRY.md` when H2 ships, and
  `loop_reach.py` gains one line: active hunts, and hunters with a qualified Yes.

---

## 11 · Slices

Each is its own commit, six gates green. Only H6 spends judge calls, and only if
D4 is yes.

| # | Slice | Done when |
|---|---|---|
| H0 | Preconditions: the CV-quality fixes on `main`; D1 decided and applied (done 2026-12-18); the founder's `golden_list_since` stamped (D3) | SQL shows the flag and the stamp; the fixes' commits are on `main` |
| H1 | Migration (§4); `services/hunt.py`, pure: `day_of(hunt, now)`, `milestones(facts, started_at)`, `next_step(facts)`; tests on in-memory facts | Tests: each rung of §7; the forward cut (an application one second before `started_at` does not count); the IST day boundary at 23:30; countdown only with a target date |
| H2 | The door: `POST /hunt` (start), `PATCH /hunt` (pause, resume, end); the `/market` header control, sheet and `Day N` chip, shown to golden-list members; the reach allowlist entry | Desktop and 375px screenshots; the `job_hunts` row in SQL after the founder's own click |
| H3 | The brief inside `golden_digest.py`: hunter cadence, compose (§6), render, the `hunters_only` flag, the hourly schedule, `--preview-to` | Shivam approves the preview. Then one week of his briefs with no double send and no wrong day |
| H4 | The API accepts `screening` and `final_round` (the DB already does); the tracker shows them; `?ask=heard` opens a row's stage control on Collections | A QA job moves from applied to screening; `response_at` is stamped; desktop and 375px |
| H5 | `scripts/hunt_record.py` (read-only) and the five-part founder test from §9 | It prints the founder's record and marks each application counted or not, with the reason |
| H6 | Only if D4 is yes: before each brief, judge up to 5 new deterministic-pile jobs for the hunter (`on_demand.enqueue_job_eval`) | Each brief's "new jobs" line is fed; spend per hunter per day logged |
| H7 | After the founder gate (§9): the door to every eligible person; a second door at the first Yes (`ApplyCapturePrompt`: "Keep count from today?") | The reach number from §10 recorded in the registry |
| H8 | The cost ledger (§14): each OpenRouter call's cost recorded against the person `llm_spender` marks | Cost per person for a day of real use reads from SQL, not from an estimate |
| H9 | Mentor's daily opener (§13): `What happened today?` opens Mentor with the hunt in context; at most two unprompted messages a day; a stage moves only on a tap; the persona's line (D15) and the distress rule | A founder conversation moves one application's stage by a tap; the distress rule is tested |
| H10 | The goodbye (§13): the record and every CV as one download, then the existing account delete; the anonymous outcome row only if D16 is yes | A QA hunt ends on an accepted offer, the download opens, and the delete runs |

**Order:** H0 → H1 → H2 → H3 → H4 → H5. H8 early, because the KPI needs it from
the founder's Day 1. H6 whenever D4 is answered. H9 rides the intern's Mentor
chatbot work. H10 before the door opens to all. H7 only after the pass bar.

---

## 12 · What this is not

- **Not a streak.** The count is days of the hunt, not days the app was opened.
  No badges, and no shaming for a missed day.
- **Not a backfill.** Nobody is enrolled who did not press Start.
- **Not a second mailer, notification kind or unsubscribe.** The digest's
  schedule runs hourly; it is still one schedule.
- **The brief is not written by a model.** Every line in it is read from rows
  Myro stores. The conversation it opens is Mentor's (§13).
- **Not public in v1.** No public `Day N` page. The story is told from the
  record once the run ends (D6).

---

## 13 · Myro the guide: one voice, a text away, and a goodbye

Added 2026-12-18 from Shivam's direction: Myro is a guide that stays with the
person until the job, in a personality that stands out, and lets them go when
they win.

**One voice, already built.** The conversation is Mentor (`MYRO_MENTOR.md`;
Mentor chat on a job sits inside the job pass, Mentor off a job is 50 coins per
10 messages, #68 §6). The chatbot the intern is building in the pipeline is
this voice with the hunt's context. It is not a second bot, and it gets no
second memory writer.

**A text away, every day.**

- The brief ends with one line: `What happened today?` It opens Mentor with the
  day, the milestones so far and today's step already in context.
- Myro says **at most two things a day unprompted**: the brief, and one
  follow-up when the brief's question went unanswered. Everything else is a
  reply to the person.
- What the person tells Mentor can move their record, but only through a tap.
  "Got a call from Deloitte" makes Mentor offer `Mark Deloitte: recruiter call`;
  the tap goes through `PUT /jobs/applications/{job_id}`. Chat text never
  writes a stage on its own.
- WhatsApp is the real "text away" in India. It waits on D9.

**The personality.** The brand voice (`marketing/BRAND.md`, the
`write-like-human` skill): a funny, sarcastic senior who is dead serious about
getting you hired. Myro is not a cheerleader.

- **Sad days.** When the person reports a rejection or says they are fed up, or
  10 days pass with nothing moving, Myro has a bad day too. It says the
  frustration out loud, roasts the situation, the market or the excuse, and
  then gives the one step. For example: *"Day 23 and Deloitte ghosted you. Rude.
  Four ATS parsers rejected me today too. Here is the one thing worth your next
  30 minutes."*
- **The line it does not cross (D15).** Myro roasts the situation and the
  effort, never the person's worth. A line like "you are useless" reads as
  banter on Day 3 and as abuse on Day 60 after the twentieth rejection, and a
  single screenshot of Myro calling a jobless person worthless is the end of
  the brand.
- **When the act stops.** Words about hopelessness or self-harm turn the
  persona off. Myro answers plainly and kindly and gives India's national
  mental-health helpline (Tele-MANAS, 14416; verify the number before shipping).

**The goodbye.** When the offer is accepted in writing, Myro does the opposite
of every app that wants you back:

1. It says goodbye in its own voice, with the record: Day N and the day each
   milestone was reached.
2. It offers every CV and the record as one download.
3. It offers `Delete my account`, the existing `DELETE /users/me`
   (`services/account_deletion.py`), and sends nothing more either way. The
   person is free not to come back.
4. Deleting removes the hunt row. Whether an anonymous outcome row survives
   (days to offer, the day of each milestone, the role family, no user id) is
   D16. It would feed a "Myro users take N days" number.

The count starts when the person presses Start, not when they install the app.
Installing is not a statement that someone is searching. The installed app's
home shows the same `Day N` chip.

---

## 14 · Money: what a hunter costs, what a hunter pays (the D30 KPI)

Added 2026-12-18. Shivam's proposal: give each person about ₹60–70 of AI before
asking for money, then charge about ₹200 after 30 days. Expansion is on hold
until Myro can show revenue per user, so this is the number to steer by.

**What exists (`ARCHITECTURE_AI_PRICING.md`, #68):**

| Item | Today |
|---|---|
| Welcome gift | **1,000 coins** (`public.welcome_coins()`, since 2026-12-03) |
| CV upload | 200 coins |
| Judging a job | 1 coin, silent |
| Job pass | 100 coins: all AI on one job (tailor, rewrites, prep, Mentor on that job), 30 presses |
| ₹199 Apply Pack | 1,500 coins (ENG7); shown when the balance hits zero |

So 1,000 coins already buys about what Shivam asked for: the upload (200), a
15-job first list (~90 judgments) and about 7 job passes, which is 5–7
tailored CVs.

**What people actually use (real people, last 30 days):**

| Fact | Number |
|---|---:|
| People who spent any coins | 42 |
| Coins spent per person: median · 90th percentile · most | **200** · 300 · 900 |
| Real people at a zero balance | **1** |
| External payments ever | 0 (BACKLOG baseline) |

The median person spends the CV upload and stops. The ₹199 door opens at zero,
and almost nobody reaches zero. **The gift is not too generous. It goes unused,
so the paywall never arrives.**

**What it costs Myro.** Myro does not record the rupee cost of any AI call
today. Estimates: judging about ₹0.10 a job (~$1.2 per 1,000 verdicts); an
upload, a tailor or a prep brief about ₹1–3 each at the models in
`llm_provider.OR_TIERS`. That estimate is not measured. On it, a person who uses
all 1,000 coins costs roughly **₹10–35, not ₹60–70.**

**Is ₹60–70 free for ₹200 at day 30 a good deal?** The margin per paying person
is good. The return per person depends on how many pay:

> ROI per hunter at D30 = (share who pay × ₹199) ÷ AI cost per hunter

| AI cost per hunter | Share who must pay to break even | Share who must pay for 3× |
|---:|---:|---:|
| ₹15 | 7.5% | 23% |
| ₹35 | 18% | 53% |
| ₹65 | 33% | 98% |

At ₹65 per person no consumer product converts enough. At ₹15 it is reachable,
but only in a cohort that is serious. Hunters are that cohort: they pressed
Start because they are searching now.

**The proposed KPI (D17):** **D30 ROI per hunter ≥ 3×**, read as the funnel:

| Checkpoint | Counts as passed |
|---|---|
| D1 | Hunt started, with a CV and a direction |
| D10 | At least one qualified application sent (M2) |
| D30 | Paid |

The leading number is the share of hunters who use at least 5 job passes by
D30, because people who never get near the end of the gift never meet the price.

**Where the charge lands for a hunter (D14).** (a) As today: ₹199 when coins
hit zero. Few people get there. (b) Time: the hunt is free for 30 days, then
₹199 per 30 days keeps the coach (brief and Mentor) with 1,500 coins included.
This matches Shivam's "charge after 30 days" and ends by itself at the
goodbye. (c) Both. *Recommended:* (b) for hunters. ₹199 already has two
meanings in the docs (1,500 coins in ENG7; the human review and 30-minute call
in OFFERING.md), so a third meaning needs one decision that settles all three.

**Measure it first (slice H8).** Record each OpenRouter call's cost against the
person `llm_spender` already marks, so cost per hunter is a ledger and not this
estimate. OpenRouter can return a call's cost in its response; confirm in their
docs when building. Without H8 the KPI's denominator is a guess.

---

## 15 · The judge's number: real criteria, then a bigger scale

Added 2026-12-18. Shivam: the score must rest on real criteria, and 0–5 is too
small a scale; use 0–10 (above 7 is a good pick) or 0–100. The hunt leans on
this number everywhere: M2, rungs 3–5 of §7, and the founder pass bar.

**What the judge does today (`services/llm_ranker.py`, `PROMPT_VERSION =
"v5-jd-reflection"`).** The model returns five parts (role_fit, comp_fit,
growth_fit, culture_fit, risk_score) and its own `overall_score`. Myro takes
the overall as given, clamped to 0–5 (`_clamp(obj.get("overall_score"), 0.0,
5.0, None)`). The overall is not computed from the parts.

**Read on prod, all verdicts of the last 60 days:**

| Fact | Number |
|---|---:|
| Verdicts | 6,035 |
| Distinct overall values | **48** |
| Median · 90th percentile | 2.4 · 3.8 |
| At or above 3.5 | 17% |
| Correlation of each part with the overall | role 0.95 · growth 0.93 · culture **0.90** · comp 0.74 · risk −0.83 |

Every part moves with the overall, including culture_fit, which is scored
against a "work style" Myro never collects. The parts are filled in to match a
gut number. They are not measured on their own.

**The scale.** 7 out of 10 is exactly today's 3.5 out of 5, doubled (and 70
out of 100 is the same line). So moving to 0–10 with 7 as a good pick changes
no threshold and no list. It also changes nothing about whether the number is
true.

**Real criteria (proposed for its own spec).** The overall is computed in code,
with weights, from criteria that each rest on evidence Myro holds:

1. Role fit to the person's target titles.
2. Must-have skills from the JD that a line of the CV proves (JD coverage;
   #60 skill evidence).
3. Level: years and seniority against the JD.
4. Pay against the floor (the CTC band against `deal_breakers`).
5. Location.
6. Growth toward the stated career goal.

culture_fit goes: Myro has no source for it. Each criterion carries the JD line
and the CV line it rests on, and a criterion with no evidence is null, not a
guess. New verdicts carry a new version. Old ones show as re-reading through
Verdict Currency (#55), with no backfill. DECISIONS APPLY1 is restated as ≥ 7
out of 10.

This is its own spec and build, written the same day:
`specs/ARCHITECTURE_JUDGE_CRITERIA.md`. Decided there (Shivam, 2026-12-18): the
score is shown out of 10 with one decimal, the lines are 7.0 and 8.0 (today's
3.5 and 4.0), pay stays beside the score, suspicious postings are hidden, and the
seven places that hard-code the bar fold into one `fit_bar` module. Every hunt read in this spec (M2,
rungs 3–5, the founder pass bar) goes through `fit_bar.qualified`, so the hunt
only needs the qualified line to keep its meaning, which 70 = 3.5 × 20
guarantees.

---

## 16 · Open decisions for Shivam

1. **D1 · Run your hunt on the real lane? DECIDED 2026-12-18 (Shivam): yes,
   unflag for the run.** Applied the same day: `is_test_account = false` on the
   founder account (9 accounts stay flagged). The spender and the counters read
   the flag through a 5-minute cache, so no redeploy. Effect, read right after:
   the north star went to 4 people and 4 applications, one of them the
   founder's; his 9 unrated Yeses from before any hunt are judged on his next
   visit (`judge_unrated_yeses`), so the north star may rise again on
   applications made with CVs built outside the product. Every small number that
   moves names him. No revenue counter reads the flag.
2. **D2 · Does a pause stop the count?** *Recommended:* no. "It took N days"
   means calendar days. A pause stops the emails only.
3. **D3 · Who sees the door during your run?** *Recommended:* only you and the
   golden list, using the existing `golden_list_since`. Open to all after the
   pass bar.
4. **D4 · May a hunt spend up to 5 judge calls a day for a hunter who is away?**
   Without it, "new jobs since yesterday" is usually empty (§1.4). Cost is about
   ₹0.5 per hunter per day at the measured ~$1.2 per 1,000 verdicts. It bends
   the 2026-10-14 rule that drains spend only while the person is on Myro.
   Pressing Start would be the consent.
5. **D5 · What is the finish line? DECIDED 2026-12-18 (Shivam): the offer
   accepted in writing.** "That's where we get a job." A received offer is M5.
6. **D6 · A public "Day N" hunt while you are still employed.** A live public
   count tells your current employer you are leaving before you have an offer.
   Check your employment contract and social-media policy; Myro cannot advise
   on that. Options: (a) live and public; (b) private run, story published after
   the offer is signed and you have resigned; (c) live but anonymous ("a Myro
   user, Day 23"). *Recommended:* (b). The story is stronger told whole, and the
   hunt record proves every number after the fact.
7. **D7 · Send on a day when nothing moved?** *Recommended:* yes. The day
   number and one step are the habit. The 7-unread self-pause (§6) keeps it
   from becoming noise.
8. **D8 · The pass bar.** The numbers in §9 (10 applications, 90% delivered,
   half the steps taken, zero invented facts, one callback) are proposals.
   Set them.
9. **D9 · A channel after email.** WhatsApp is where people in India read. It
   costs per message and needs Meta business verification. *Recommended:* park
   until the email's step-taken rate is known.
10. **D10 · Decouple the brief from the digest go-live?** Turning on the hourly
    schedule for your brief would also start the 3-day digest to new signups
    (#62 R5) unless the route runs hunters only. *Recommended:* hunters only
    until you approve the digest preview on its own.
11. **D11 · Brief time:** any hour (recommended) or fixed slots, and the default
    (proposed 8 am IST).
12. **D12 · This repo is public. DECIDED 2026-12-18 (Shivam): commit it.** The spec names the founder run but not your
    employer or your application history; those are in a private note outside
    the repo. Confirm this level of detail is fine before it is committed.
13. **D13 · The judge's scale and criteria (§15). DECIDED 2026-12-18:** out of
    10, lines 7.0 and 8.0, computed from evidenced criteria. Detail and the
    judge's own decisions (JD1–JD11) live in `ARCHITECTURE_JUDGE_CRITERIA.md`.
14. **D14 · Where a hunter pays (§14).** Coins at zero, time at day 30, or
    both. *Recommended:* time: free for 30 days, then ₹199 per 30 days keeps the
    coach. This also settles what ₹199 means, which the docs give two answers to
    today.
15. **D15 · How hard Myro roasts (§13).** *Recommended:* the situation, the
    market and the excuse, never the person's worth, and the act stops at any
    sign of distress.
16. **D16 · Keep an anonymous outcome when someone deletes after the goodbye?**
    Days to offer and milestone days, with no user id, only if they tick yes.
17. **D17 · The KPI.** *Proposed:* D30 ROI per hunter ≥ 3×, with D1 → D10 → D30
    checkpoints (§14). Is "D10" the checkpoint you meant, or should the price
    land at day 10 instead of 30?
