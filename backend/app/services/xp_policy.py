"""Shared XP economy constants.

Keep spend/earn amounts here so routers and tests do not drift from the
user-facing XP explanations.
"""

from __future__ import annotations

from dataclasses import dataclass

DIARY_ENTRY_XP = 30
LINKEDIN_PROFILE_XP = 50

# The welcome gift is not here: the database grants it when a profile row is
# made (DECISIONS XP-DB1), and `public.welcome_coins()` is its one number.

# Behavioural reward — granted once per job added to the tracker (any source:
# manual, pasted JD, or parsed file/image). Extraction itself stays free.
ADD_JOB_REWARD_XP = 20

# Following a company is FREE — the compare-slot cap is the only constraint.
# (The old FOLLOW_COMPANY_XP_COST/FLOOR were retired 2026-07-19; following no
# longer spends coins.)
FOLLOWED_COMPANY_LIMIT = 10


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


# ── AI_PRICES: every action that can reach a paid AI provider (#68) ─────────
#
# The one place an AI price lives. A route that can reach `llm_provider` or
# `embeddings` (OpenRouter) is named here with what it charges, and the route
# reads that number through `price()`. `test_ai_prices.py` walks the source from
# every route's endpoint and fails on one that reaches AI without a row, or on a
# row naming a route that no longer exists: a new AI door ships priced, or with
# its reason written down. A price with no caller is worse than no price.
#
# Exactly one of the four is set on each row:
#   coins    charged per press (the route reads it through `price()`)
#   owed     runs AI uncharged today; the #68 chunk that prices it
#   part_of  a step of another action, priced with it (#68 §2.2: one press,
#            one price, however many AI calls it fans into)
#   exempt   why it carries no price
#
# Every charge has floor 0: the person holds the full price or the press is
# refused (#68 Q6, nothing goes negative). Owed charges land in P2 (presses),
# P4 (every judged job, 1 coin) and P5 (visitors).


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

AI_PRICES: dict[str, AIPrice] = {
    # Priced.
    "cv_upload": AIPrice(  # ADR-0004; a cached parse replays free, a failed one is refunded
        routes=("POST /cv/upload", "POST /cv/upload/finalize", "POST /cv/text",
                "POST /onboarding/baseline/approve"),
        coins=200,
    ),
    # Flat per Myro Search run (CONTEXT.md "Match Run"); P4 replaces it with 1 coin per job judged.
    "match_run": AIPrice(routes=("POST /preflight/run", "POST /jobs/refresh"), coins=100),
    # Charged on delivery and only when it reworks experience; the cached proposal replays free.
    "cv_weave": AIPrice(routes=("POST /cv/weave",), coins=100),
    # Proposing is free; charged only when the person keeps the proposal.
    "restructure_cv": AIPrice(routes=("POST /cv/versions/{version_id}/restructure",), coins=50),
    # Charged on success; replay free. The search list and extension search stay free.
    "reach_pack": AIPrice(routes=("POST /jobs/{job_id}/reach/pack",), coins=50),
    "prep_brief": AIPrice(routes=("POST /jobs/{job_id}/prep/brief",), coins=50),  # on success; replay free
    "analyse_job": AIPrice(routes=("POST /jobs/analyse/{job_id}/stream",), coins=50),
    # Steps of a priced action.
    "weave_interview": AIPrice(routes=("POST /cv/weave/interview", "POST /cv/weave/answer"), part_of="cv_weave"),
    "myro_search_proposals": AIPrice(routes=("POST /preflight/proposals",), part_of="match_run"),
    # Charged only when a rewrite or variants come back; a question back is free.
    "rewrite_bullet": AIPrice(
        routes=("POST /cv/rewrite-bullet", "POST /cv/rewrite-bullet/stream", "POST /cv/rewrite-bullet/variants"),
        coins=50,
    ),
    # Charged before the projected paper is written; refunded if the write fails.
    "project_rewrite": AIPrice(routes=("POST /cv/reservoir/project",), coins=50),
    # Charged only when the writer drafted an answer; profile answers are free.
    "filing_answers": AIPrice(routes=("POST /jobs/{job_id}/filing/answers",), coins=50),
    # Message 1 of a conversation, then every 11th: 50 per 10 (routers/mentor.charges_turn).
    "mentor_chat": AIPrice(routes=("POST /mentor/converse",), coins=50),
    # Charged only when a new canvas is written; a skipped refresh is free.
    "persona_refresh": AIPrice(routes=("POST /memory/persona/refresh",), coins=50),
    # Runs AI, charged by nobody yet: P2 prices the press.
    "gap_plan": AIPrice(routes=("POST /cv/{job_id}/gap-plan",), owed="P2"),
    "jd_coverage": AIPrice(routes=("POST /cv/jd-coverage", "POST /cv/jd-coverage/answer"), owed="P2"),
    "career_ingest": AIPrice(
        routes=("POST /cv/reservoir/ingest", "POST /cv/reservoir/stories/{story_id}/answer"), owed="P2",
    ),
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
                "POST /cv/rewrite-bullet/apply", "POST /upskilling/sets/{set_id}/submit"),
        exempt=_RETAG,
    ),
    "match_run_progress": AIPrice(
        routes=("GET /jobs/refresh/{ticket_id}", "GET /jobs/refresh/{ticket_id}/stream"),
        exempt="reads a run's progress and starts nothing; the walk reaches the run through JobRefresh",
    ),
}


def price(action: str) -> int:
    """The coins one press of `action` costs. Only a priced row has one."""
    coins = AI_PRICES[action].coins
    if coins is None:
        raise ValueError(f"{action} has no coin price in AI_PRICES")
    return coins
