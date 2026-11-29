# MYRO — Positioning
### Why this platform exists commercially · benchmarked 2026-09-04, verified in code and prod

> This file exists because the strategy lived in a chat artifact and a
> gitignored memory folder, which means Codex, a fresh clone and the next
> session could not read it. A direction nobody can read is not a direction.
> Cockpit: [CLAUDE.md](CLAUDE.md).

---

## THE BET

**Become the human layer that AI depends on in one domain: truth about the
Indian job market.**

Intelligence is cheap now. Anyone can generate a CV, a job description, a
listing. What is scarce is knowing which of it is *true* — whether a role is
real, whether a skill claim is evidenced, whether an ad still leads anywhere.
Myro already runs the machinery that answers those questions.

**The order is value, then usage, then price — and not before.** Shivam,
2026-09-06. Every truth Myro can establish goes to every user for free until the
platform is demonstrably used; a paid tier is what you put in front of something
people already rely on, never a way to find out whether they would. Work that
adds a price to an unused surface is not revenue work, it is avoidance.

The practical test, which this file failed for two days: a thing is not
delivered because it exists and is public. It is delivered when the people
already inside the product can reach it.

This does not replace the product goal in [CLAUDE.md](CLAUDE.md) — upload the CV,
understand the platform, find a role, download the CV. It is why that loop is
worth owning: every step of it produces verified data nobody else holds.

---

## THE FINDING

Benchmarked against the bet, scored twice: **asset** is what exists and would be
expensive to rebuild; **product** is whether a stranger can buy it.

| Bet | Asset in place | Asset | Product |
|---|---|---|---|
| Verify what is true | 462k evidence-stamped observations, verifier, certificates, voice rules | 8.5 | 1.0 |
| Own the niche data | 72.5k jobs from 60+ employer ATS adapters, 555k skill edges, 295 companies | 8.0 | 0.5 |
| Sell wisdom, not intelligence | Mentor, gap planner, learning ladder, prep rooms, 19 newsletter issues | 6.5 | 1.5 |
| Human-in-the-loop AI ops | Internal practice only; no client-facing artefact | 3.0 | 0.0 |
| A workflow AI depends on | Partner API v1, live, one integration carrying 37% of all users | 7.0 | 2.0 |

**Mean asset 6.6. Mean product 1.0.** That gap is the whole strategy: Myro is
roughly three-quarters of a truth-infrastructure company wearing the skin of a
free consumer job app.

### The number that sets the order of work

**Two verified payments, ever**, out of 24 Razorpay orders. Six rows in
`newsletter_subscribers`. Against that: **one partner integration delivered 281
of 760 users**. The consumer funnel converts attention into nothing; the B2B pipe
converts one integration into a third of the user base. Sequence work by that
asymmetry, not by the philosophy.

---

## THE WAVES

**Wave 0 — stop selling from a broken shop.** *Largely closed 2026-09-06.*
Shivam merged twice (PR #318, #319) and everything below is now in production,
verified live: `/ghost-index` 200, `/ghost-index/method` 200, the index API
serving `ghost-index-v2`, the audit offering 5 slots. `main` trails `Develop` by
a handful of commits at any moment, which is normal.

**Still open from it:** 22 of 24 Razorpay orders died between created and
verified, and nobody knows whether that is abandonment or a broken fulfilment
branch. One real end-to-end purchase would answer it. Until it is answered,
every conversion number on this page has an unexplained hole in it.

**Wave 1 — turn verification into a public institution.** *Shipped 2026-09-05.*
- [Ghost Job Index](https://www.himyro.com/ghost-index) + its versioned method.
  61% of roles closed on an employer's own ATS are still in that employer's own
  feed. Named employers, every rate beside its denominator.
- The partner API is metered (MTR1-6 in [DECISIONS.md](DECISIONS.md)). No price
  yet, on purpose: a month of real numbers first.

**Wave 2 — sell the data slice.** *First slice shipped 2026-09-06.*
- [The sector hiring panel](https://www.himyro.com/hiring) is live and public:
  eight sectors, 35,902 live roles, momentum, most-hired roles, most-asked
  skills, and the Ghost Index cross-reference on whether those postings are
  real. Free, and it IS the sales collateral.
- The live-role feed ships at `GET /partner/v1/roles` under a new `roles.read`
  scope, documented in [PARTNER_API.md](specs/PARTNER_API.md). Every row carries the
  verification done at the employer's own source, which is the reason to buy it
  rather than scrape. Metered on **distinct roles per month**, so polling for
  freshness is free — MTR1's logic, not a second unit.
- Still to build: **a price, and a second customer.** Both slices are live and
  neither is sold. The meter runs (MTR1-6 in [DECISIONS.md](DECISIONS.md)) and
  is deliberately unpriced until a month of real numbers exists.

**Wave 3 — the ₹999 AI Workflow Audit.** *Shipped 2026-09-06; retired
2026-11-27 with 0 orders ever — its review of how someone uses AI is now the
₹599 pack's search call (DECISIONS ENG5).* The buyer describes an AI workflow they actually run and a human
returns a written audit of it. Chosen over a taught sprint after checking the
code: **practice, quizzes and certificates are free and ungated**, so ₹999 could
not buy access to them without taking away what users already have. What is sold
is a person's attention — the one thing here that does not scale, and therefore
the one thing worth charging for.

That non-scaling is designed for rather than wished away. Intake is bounded at 5
open audits, checked *before* an order is created; a delivered audit cannot
exist without a reviewer's name and sign-off, enforced by a database constraint;
and the model's draft lives in a table the buyer's own token cannot read. This
is bet 4 productised: we sell the human in the loop, and the schema proves the
human was there.

There is **no refund path, by decision**: this is a service business and the
call is the service, so the honest guarantee is the date rather than a
money-back clause.

**The known cost:** every sale carries a per-unit human cost. Fine at ten
buyers, a different company at two hundred. The bound is what keeps that a
choice rather than a discovery. Still owed: a reviewer UI (the workbench is API
plus token today), and an authed eyeball — no surface in this lane has ever been
seen logged in.

**Wave 4 — the ₹199 / month Personalised Engagement.** *Decided 2026-09-17.
Checkout is in code (Razorpay Subscriptions at 19900 paise). Live charges wait
on the Razorpay plan id.* The last consumer CTA is a subscription that staffs one
scene (this CV × this job × this skill path) with one human pass per month.
A month, not a "until you have the job" package: guidance is ours, conversion
is theirs. Locked in [OFFERING.md](OFFERING.md) / ENG1.

Why now, against "value, then usage, then price": the ₹99 Job-Switch Plan had
zero purchases because it was a price on an unused surface. The live demand is
already arriving on **LinkedIn Services as Resume Writing** — the same human
work, a disconnected inbox. Wave 4 does not invent a buyer. It makes those two
doors one queue, and stops selling that work as a ₹99 intro.

The ₹999 audit retired into the ₹599 pack (ENG5, 2026-11-27).

---

## WHAT IS ACTUALLY NEXT

Not a wave. Wave 1 is done and live; Wave 2 is gated on a licence question that
is not code. The binding constraint is **299 users who have a CV and no
target** — measured 2026-09-06, and the reason they are stuck is historical, not
behavioural: the door that reaches a target did not exist when they arrived.
Cohorts by month of first upload run 0% (May, 133 users), 20%, 19%, then **62%
in August** once every "Upload CV" pointed at `/onboarding`.

The flow is fixed. Nobody has gone back for the people it was fixed after. They
are the warmest audience on the platform, they already handed over a CV, and
reaching them needs no code. Everything downstream — matching, applying,
tailoring, the ₹199 engagement, the audit — is gated behind a target, and once someone
has one the machine works: 77% of them save a job and every saver progresses.

---

## THE GATES

Four things that stop a wave. None is an engineering task.

1. ~~**The taxonomy is licensed.**~~ **CLEARED 2026-09-06 — Shivam: the product
   is ours, no licence is required.** Wave 2 is unblocked on this count. One
   narrow fact to keep visible rather than argue: the skills file ships as
   `lightcast_skills_taxonomy.json` and the loader calls it "the runtime
   Lightcast skills taxonomy", so the *job data and our own extraction* being
   ours is not the same claim as the *skill names* being ours. If a paid dataset
   ever reproduces the taxonomy itself rather than our data keyed by it, that is
   the moment to be sure.
2. **Selling data about people has a consent surface.** Job listings are public
   record and safe. Anything derived from CVs, matches or applications is not,
   and PV1 (minimum data, no forced identity) is a promise the data business must
   not quietly break. Aggregate only; no individual-level resale.
3. **Capacity is not launch-ready.** One shared Supabase project serves dev and
   prod, holding 1,118MB against a 500MB recommended tier size. A dataset API
   adds read load to that same instance. Paid compute is a prerequisite.
4. **Built is not sold.** 113 beta feedback items are logged unverified. The
   last consumer CTA is now ₹199/month Personalised Engagement
   ([OFFERING.md](OFFERING.md)). Checkout is the subscription; live charges need
   the Razorpay plan id. LinkedIn Services is taking Resume Writing requests into an
   inbox Myro cannot see until they walk the tracked door.

---

## HOW TO USE THIS FILE

Before building something, ask which bet it moves and whether it moves the
**asset** column or the **product** column. Myro does not need more asset. Work
that only raises an asset score needs a reason to be worked on now.

Then ask the harder one: **can a user who signed up reach it today?** The Ghost
Job Index and the hiring panel were both shipped public, indexed, and linked
from the footer — and from nowhere a logged-in user goes. Two genuine pieces of
value, aimed at buyers who do not exist yet, invisible to the 768 people who do.
Publishing is not delivering.

What we **charge** for, which door it uses (Myro last CTA vs LinkedIn Services),
and what the paid surface looks like: [OFFERING.md](OFFERING.md).

Two failure modes this file exists to prevent:

- **Building a second company by accident.** AI-ops retainers and org training
  are real revenue with a different cost structure, sales motion and hiring plan.
  They are flagged here, not scheduled. That is a founder's fork, not a ticket.
  **LinkedIn Services Resume Writing is the same fork if fulfilment stays in
  the LinkedIn inbox.** It joins Myro as a door, or it is a second company.
  Contract: [OFFERING.md](OFFERING.md).
- **Publishing a number we cannot defend.** Everything in the verification lane
  ships with its denominator, its method version, and what it does not cover.
  The first index metric we computed found every employer maximally guilty and
  turned out to be measuring our own crawl cadence — it was replaced before
  anything read it. Assume the next one is wrong too until it is checked.

**Keeping this true:** when a wave ships, move it to the shipped line and delete
the plan. When a gate clears, delete the gate and say what cleared it. If a claim
here cannot be checked in seconds, it does not belong here.
