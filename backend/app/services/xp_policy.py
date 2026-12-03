"""Shared XP economy constants.

Keep spend/earn amounts here so routers and tests do not drift from the
user-facing XP explanations.
"""

from __future__ import annotations

from dataclasses import dataclass

WELCOME_XP = 3000
DIARY_ENTRY_XP = 30
LINKEDIN_PROFILE_XP = 50

# Behavioural reward — granted once per job added to the tracker (any source:
# manual, pasted JD, or parsed file/image). Extraction itself stays free.
ADD_JOB_REWARD_XP = 20

# Per-bullet Mentor rewrite is FREE and has no constant, deliberately.
#
# There was a `REWRITE_BULLET_XP_COST = 0` here, described as pricing "pending
# Shivam". It was not pending: no router ever imported it. All four rewrite
# endpoints (routers/cv/skill_edit.py, routers/public.py) charge nothing and
# import no policy, so setting the number would have changed nothing while
# teaching every reader that a charge existed and was currently zero.
#
# The CV-fix wedge stays free on purpose — it is the first thing a new user
# does, and taxing it taxes the funnel. If a charge is ever wanted, add the
# constant AND the charge_or_raise call in the same commit; a price with no
# caller is worse than no price.

# Whole-CV "Restructure with Mentor" (DESIGN_cv_playground_redesign §6.2, CVJT1).
# Proposing is FREE; the charge fires ONLY when the user KEEPS the proposal, so
# failed / rejected / discarded proposals cost nothing. Floor 0 (premium action —
# the user must hold the full cost; no debt).
RESTRUCTURE_CV_XP_COST = 20
RESTRUCTURE_CV_XP_FLOOR = 0

# Following a company is FREE — the compare-slot cap is the only constraint.
# (The old FOLLOW_COMPANY_XP_COST/FLOOR were retired 2026-07-19; following no
# longer spends coins.)
FOLLOWED_COMPANY_LIMIT = 10

# Per-job Reach Pack (backlog #35, ADR-0018): the automated full reach plan —
# outreach drafted in the user's voice from their CV + referral-ask + timing +
# any warm intros. The free tier (which roles to search, search URLs) charges
# nothing; this is the LLM-bearing pack. Floor 0 (premium action; charged on
# success only, idempotent replay is free). The one-click extension search and
# the in-drawer search list stay free.
REACH_PACK_XP_COST = 50
REACH_PACK_XP_FLOOR = 0

# Preparations room day-of brief (grill lock Q5, 2026-07-15): the ONE paid
# artifact in the prep room — coverage / rehearse / drills / gap-banking stay
# free (never tax the flywheel). Charged on success only; replay free.
PREP_BRIEF_XP_COST = 30
PREP_BRIEF_XP_FLOOR = 0

# "Tailor with Mentor" whole-CV weave (grill lock L6, 2026-07-16 — memory
# project_tailor_weave_mentor): flat 50 per weave RUN, explicit tap only, charged
# on delivery (provider failure charges nothing); the cached proposal replays
# free. Interview, answer-banking, and apply stay free. Floor 0.
CV_WEAVE_XP_COST = 50
CV_WEAVE_XP_FLOOR = 0

# Standardized matcher: every match run costs the same flat price — no free tier, no
# vanity surcharge (reverses the old "free when new jobs / 150 for vanity" waiver,
# #36 N2). A run is the strong-judgment triage + 6-block eval over the overlap ∪
# title_filter pool; the user pays 100 to ask Myro to match. See CONTEXT.md "Match Run".
MATCH_RUN_COST = 100

# ADR-0004 — LLM-bearing actions cost XP. Floor 0 for core flows.
CV_UPLOAD_XP_COST = 200
CV_UPLOAD_XP_FLOOR = 0

# One job read against the person's CV, streamed (`/jobs/analyse/{id}/stream`).
ANALYSE_XP_COST = 10

# A job deepener answer. The first one on an account is free.
DEEPEN_XP_COST = 5

# Upskilling ladder (PRD §4.3). Strictly performance-based: tokens are earned
# ONLY on a clear, and ONLY the first clear of each (skill, level). Below the
# pass bar earns nothing — no participation floor. Score → award tier:
#   10/10 → +50 (Perfect)   9/10 → +30 (Pass)   8/10 → +20 (Pass)   ≤7/10 → 0.
# The first-clear idempotency rides the existing reward_xp RPC keyed by
# (action='upskilling_clear', ref_table='quiz_attempts', ref_id=attempt_id).
UPSKILLING_SET_SIZE = 10
UPSKILLING_PASS_BAR = 8
UPSKILLING_CLEAR_TIERS = {10: 50, 9: 30, 8: 20}  # score → tokens (first clear only)


def upskilling_award_for(score: int) -> int:
    """Tokens for a set score — first clear only; below the bar earns 0."""
    return UPSKILLING_CLEAR_TIERS.get(score, 0) if score >= UPSKILLING_PASS_BAR else 0


# ── AI_PRICES: every action that can reach a paid AI provider (#68 P0) ──────
#
# A route that can reach `llm_provider` or `embeddings` (OpenRouter) must be
# named here, with what it charges TODAY. `test_ai_prices.py` walks the source
# from every route's endpoint and fails on one that reaches AI without a row, or
# on a row naming a route that no longer exists. So a new AI door cannot ship
# unpriced by accident; it ships priced, or with its reason written down.
#
# Exactly one of the four is set on each row:
#   coins    charged per press today (the constant the route already reads)
#   owed     runs AI uncharged today; the #68 chunk that prices it
#   part_of  a step of another action, priced with it (#68 §2.2: one press,
#            one price, however many AI calls it fans into)
#   exempt   why it carries no price
#
# The numbers here are today's. The #68 §3 prices land in P1, the owed charges
# in P2 (presses), P4 (every judged job, 1 coin) and P5 (visitors).


@dataclass(frozen=True)
class AIPrice:
    routes: tuple[str, ...]
    coins: int | None = None
    owed: str | None = None
    part_of: str | None = None
    exempt: str | None = None


_MEMORY = "memory upkeep Myro runs for itself (persona, distillation, recall vectors); part of what started it"
_FORWARD = "forward pass on a read: finishes work the person started (CLAUDE.md, never a new start)"
_RETAG = "a CV edit is free; the skill re-tag it queues is part of the edit"
_NO_CLIENT = "no screen, extension or MCP calls it (checked 2026-12-03)"

AI_PRICES: dict[str, AIPrice] = {
    # Priced today.
    "cv_upload": AIPrice(
        routes=("POST /cv/upload", "POST /cv/upload/finalize", "POST /cv/text",
                "POST /onboarding/baseline/approve"),
        coins=CV_UPLOAD_XP_COST,
    ),
    "match_run": AIPrice(routes=("POST /preflight/run", "POST /jobs/refresh"), coins=MATCH_RUN_COST),
    "cv_weave": AIPrice(routes=("POST /cv/weave",), coins=CV_WEAVE_XP_COST),  # only when it reworks experience
    "restructure_cv": AIPrice(
        routes=("POST /cv/versions/{version_id}/restructure",), coins=RESTRUCTURE_CV_XP_COST,  # on keep
    ),
    "reach_pack": AIPrice(routes=("POST /jobs/{job_id}/reach/pack",), coins=REACH_PACK_XP_COST),
    "prep_brief": AIPrice(routes=("POST /jobs/{job_id}/prep/brief",), coins=PREP_BRIEF_XP_COST),
    "analyse_job": AIPrice(routes=("POST /jobs/analyse/{job_id}/stream",), coins=ANALYSE_XP_COST),
    "deepen_job": AIPrice(routes=("POST /jobs/{job_id}/deepen/{prompt_key}/stream",), coins=DEEPEN_XP_COST),
    # Steps of a priced action.
    "weave_interview": AIPrice(routes=("POST /cv/weave/interview", "POST /cv/weave/answer"), part_of="cv_weave"),
    "myro_search_proposals": AIPrice(routes=("POST /preflight/proposals",), part_of="match_run"),
    "intake_place_metric": AIPrice(routes=("POST /cv/intake-place-metric",), part_of="intake_draft"),
    # Runs AI, charged by nobody yet: P2 prices the press.
    "rewrite_bullet": AIPrice(
        routes=("POST /cv/rewrite-bullet", "POST /cv/rewrite-bullet/stream", "POST /cv/rewrite-bullet/variants"),
        owed="P2",
    ),
    "gap_plan": AIPrice(routes=("POST /cv/{job_id}/gap-plan",), owed="P2"),
    "jd_coverage": AIPrice(routes=("POST /cv/jd-coverage", "POST /cv/jd-coverage/answer"), owed="P2"),
    "intake_draft": AIPrice(routes=("POST /cv/intake-draft",), owed="P2"),
    "project_rewrite": AIPrice(routes=("POST /cv/reservoir/project",), owed="P2"),
    "filing_answers": AIPrice(routes=("POST /jobs/{job_id}/filing/answers",), owed="P2"),
    "mentor_chat": AIPrice(routes=("POST /mentor/converse",), owed="P2"),
    "career_ingest": AIPrice(
        routes=("POST /cv/reservoir/ingest", "POST /cv/reservoir/stories/{story_id}/answer"), owed="P2",
    ),
    "persona_refresh": AIPrice(routes=("POST /memory/persona/refresh",), owed="P2"),
    # Every route that judges a job: P4 meters 1 coin per job judged.
    "judge_jobs": AIPrice(
        routes=(
            "POST /jobs/feed/warm", "POST /jobs/feed/read-more", "POST /jobs/{job_id}/brain",
            "POST /jobs/import", "PUT /jobs/applications/{job_id}", "POST /jobs/internships/{job_id}/apply",
            "POST /jobs/{job_id}/filing/receipt", "POST /jobs/matches/retry", "PUT /onboarding/target",
            "POST /onboarding/baseline/{baseline_id}/confirm-skills", "GET /users/me",
        ),
        owed="P4",
    ),
    # Visitors have no coins: P5 gives one free try per door.
    "visitor_doors": AIPrice(
        routes=(
            "POST /public/score-cv", "POST /public/jobs/{job_id}/fit-preview", "POST /public/restructure",
            "POST /public/rewrite-bullet", "POST /public/rewrite-bullet/variants", "POST /public/job-search",
        ),
        owed="P5",
    ),
    # No price, on purpose.
    "add_job": AIPrice(
        routes=("POST /jobs/import/extract-url", "POST /jobs/import/extract-text",
                "POST /jobs/import/extract-file", "POST /jobs/import/preview"),
        exempt="reading a job the person adds stays free, with its +20 reward (#68 Q2); judging it is metered",
    ),
    "human_check_draft": AIPrice(
        routes=("POST /admin/human-checks/{check_id}/claim",),
        exempt="the reviewer's LinkedIn draft for a Human Check, which the person paid for in rupees (#68 §2.4)",
    ),
    "memory_upkeep": AIPrice(
        routes=("PATCH /career-profile", "POST /memory", "GET /memory/persona", "GET /home/bootstrap"),
        exempt=_MEMORY,
    ),
    "forward_pass_reads": AIPrice(
        routes=("GET /cv/structured", "GET /cv/reservoir/profile", "GET /cv/reservoir/status",
                "GET /cv/reservoir/review"),
        exempt=_FORWARD,
    ),
    "skill_retag": AIPrice(
        routes=("POST /cv/skill-edit", "PUT /cv/master", "POST /cv/master/revisions/{revision_id}/restore",
                "POST /cv/rewrite-bullet/apply", "POST /cv/merge-bullet/apply",
                "POST /upskilling/sets/{set_id}/submit"),
        exempt=_RETAG,
    ),
    "match_run_progress": AIPrice(
        routes=("GET /jobs/refresh/{ticket_id}", "GET /jobs/refresh/{ticket_id}/stream"),
        exempt="reads a run's progress and starts nothing; the walk reaches the run through JobRefresh",
    ),
    "no_client": AIPrice(
        routes=("POST /jobs/intent-chat", "POST /jobs/intent-chat/apply", "POST /cv/merge-bullet",
                "POST /cv/versions/{version_id}/polish"),
        exempt=_NO_CLIENT,
    ),
}
