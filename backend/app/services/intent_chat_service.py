"""intent_chat_service — Myro reading what someone wants from their search.

`mentor.converse` calls `converse(profile, messages, provider)` on every Mentor
surface: Mentor chat interviews (ONE focused question at a time, never a form),
and Myro Search's "say what you want" step extracts. When it understands enough
it proposes a CONCRETE filter diff -> {reply, proposed_diff|None}.

The LLM never mutates anything — it only proposes. The person answers each
proposed line in Myro Search, and `/preflight/order/apply` writes it.
"""
from __future__ import annotations

import json
import logging
from typing import Any, Literal

from app.services import myro_voice
from app.services.career_target import MAX_TARGET_ROLES
from app.services.llm_provider import LLMProvider, LLMProviderError
from app.services import direction

logger = logging.getLogger("myro.intent_chat")

_MAX_TOKENS = 500
_MAX_TURNS = 12  # bound the conversation the model sees

_TASK = (
    "THIS SURFACE: the feed disappointed them. You are shaping the search after "
    "they have already told you what they want — ask what was wrong, then propose "
    "a concrete change. The pre-flight BEFORE a search is a different call "
    "(extract mode): it already asked the one question.\n"
    "RULES:\n"
    "- Ask at most ONE focused question per reply. Never dump a list of questions "
    "or read like a form. Short.\n"
    "- Use what you already know (their current target roles / locations / "
    "seniority below) — don't re-ask what you already have.\n"
    "- When you understand enough to improve the search, STOP asking and propose a "
    "concrete change. Do not over-interview.\n"
    "- Only propose REAL changes grounded in what they said. Never invent a "
    "location or role they didn't imply.\n"
    "Return ONLY a compact JSON object, no prose outside it:\n"
    '  "reply": your next message to them (a question, or a one-line '
    "summary of the change you\\'re proposing),\n"
    '  "proposed_diff": null while still clarifying, OR an object once you propose '
    "a change:\n"
    '     {"add_roles": [titles to add], "remove_roles": [titles to drop], '
    '"locations": [replacement target locations] or [], "seniority": one of '
    '"intern|entry|mid|senior|lead|executive" or null, "work_mode": '
    '"remote|hybrid|onsite" or null, "salary": short text or null, '
    '"deal_breakers": [things they will not accept] or [], "career_goal": '
    'where they want to be, in their words, or null, "superpower": what they '
    'are unusually good at, in their words, or null}\n'
    "Leave arrays empty and scalars null when a field isn't changing.\n"
    "- deal_breakers / career_goal / superpower are the three inputs the run uses "
    "that a form asks for and most people cannot answer cold. Fill them from what "
    "they SAY, in their own words — never from what you assume a person like them "
    "would want."
)

# Pre-flight screen 1 already asked. A question in `reply` has no yes/no on that
# screen, so it cannot be closed. Extract every named claim into proposed_diff;
# a memory extra (another city they once mentioned) is also a field they can
# settle — never a sentence they cannot answer.
EXTRACT_TASK = (
    "THIS SURFACE: they have just told you, in one utterance, what work they "
    "want you to look for. Screen 1 already asked the one question. Your job "
    "now is to EXTRACT what they named into proposed_diff so they can yes/no "
    "each claim. You are not interviewing.\n"
    "RULES:\n"
    "- proposed_diff MUST include every role, location, and pay floor they named "
    "in this utterance, in their words, tidied. Do not drop a named claim "
    "because you also have something else to float.\n"
    "- If memory holds an extra they did not say just now (another city, a "
    "seniority), put it in proposed_diff as its own field so they can settle "
    "it. Do not ask about it.\n"
    "- TWO SEARCHES: if they named two distinct kinds of work rather than one "
    "said several ways (\"15-20 consulting and 15-20 marketing\", \"both "
    "product and strategy roles\"), put the SECOND one in `second_search` and "
    "leave the first in add_roles. Two ways of saying one intent "
    "(\"Software Engineer / Full Stack / Frontend\") is ONE search — leave "
    "second_search null. When in doubt it is one search.\n"
    "- reply is ONE short sentence acknowledging what you heard. Never a "
    "question. No question mark.\n"
    "- Only propose things grounded in this utterance or in the memory below. "
    "Never invent a role or place that is in neither.\n"
    "Return ONLY a compact JSON object, no prose outside it:\n"
    '  "reply": one-line acknowledgement, never a question,\n'
    '  "proposed_diff": an object with the fields they named (empty arrays / '
    "nulls for the rest):\n"
    '     {"add_roles": [titles to add], "remove_roles": [titles to drop], '
    '"locations": [target locations] or [], "seniority": one of '
    '"intern|entry|mid|senior|lead|executive" or null, "work_mode": '
    '"remote|hybrid|onsite" or null, "salary": short text or null, '
    '"deal_breakers": [things they will not accept] or [], "career_goal": '
    "where they want to be, in their words, or null, \"superpower\": what they "
    "are unusually good at, in their words, or null, \"second_search\": "
    '{"label": two or three words naming it, "role_titles": [titles]} or null}\n'
    "Leave arrays empty and scalars null when a field isn't changing.\n"
    "- deal_breakers / career_goal / superpower are filled from what they SAY, "
    "in their own words — never from what you assume a person like them would want."
)

# Both surfaces are Myro speaking TO the reader, so both are composed once here
# and used verbatim by converse() below — the string the voice contract checks is
# the string sent to the model. Recomposing at call time is what let this module
# alone drift out from under the one-Myro contract (06d0b512).
_SYSTEM = myro_voice.speaking_to_reader(_TASK)
_EXTRACT_SYSTEM = myro_voice.speaking_to_reader(EXTRACT_TASK)

_EXTRACT_ACK = "Got it. Say yes to the ones that are right."
_INTERVIEW_FALLBACK = (
    "Tell me what kind of role you're really after — the title, the place, or "
    "what's been missing in what you've seen."
)


def reply_for_extract(reply: str) -> str:
    """A question in the pre-flight bubble cannot be closed. Strip it."""
    text = (reply or "").strip()
    if not text or "?" in text:
        return _EXTRACT_ACK
    return text


def _profile_context(profile: dict[str, Any]) -> str:
    titles = list(direction.of(profile).titles)
    locations = direction.locations(profile)
    seniority = profile.get("target_seniority") or "any"
    lines = [
        f"Current target roles: {', '.join(titles) or 'none set'}.",
        f"Current target locations: {', '.join(locations) or 'none set'}.",
        f"Current seniority: {seniority}.",
    ]
    # Phase-4 semantic recall: what Myro already remembers about this person,
    # relevant to what they just said. Use it — don't re-ask what you already know.
    known = [f for f in (profile.get("known_facts") or []) if f]
    if known:
        lines.append("What Myro remembers about them: " + "; ".join(known) + ".")
    stories = [s for s in (profile.get("known_stories") or []) if s]
    if stories:
        lines.append("Career stories Myro holds for them: " + "; ".join(stories) + ".")
    return "\n".join(lines)


def _strip_fence(text: str) -> str:
    text = (text or "").strip()
    if text.startswith("```"):
        text = text.split("```", 2)[1] if "```" in text[3:] else text.strip("`")
        text = text[4:].strip() if text.lower().startswith("json") else text.strip()
    return text


async def converse(
    profile: dict[str, Any],
    messages: list[dict[str, str]],
    provider: LLMProvider | None,
    *,
    mode: Literal["interview", "extract"] = "interview",
) -> dict[str, Any]:
    """One turn: given the conversation so far, return the next reply + optional diff.

    `extract` is the pre-flight after they have already said what they want —
    every named claim becomes a proposal, the reply is never a question.
    `interview` is the disappointed-feed chat, which still asks one thing at a time.
    """
    extract = mode == "extract"
    fallback = {
        "reply": _EXTRACT_ACK if extract else _INTERVIEW_FALLBACK,
        "proposed_diff": None,
    }
    if provider is None or not messages:
        return fallback

    system = _EXTRACT_SYSTEM if extract else _SYSTEM
    convo = [{"role": "system", "content": system + "\n\n" + _profile_context(profile)}]
    for m in messages[-_MAX_TURNS:]:
        role = "assistant" if m.get("role") == "assistant" else "user"
        convo.append({"role": role, "content": str(m.get("content", ""))[:1500]})

    try:
        raw = await provider.complete(convo, max_tokens=_MAX_TOKENS)
    except LLMProviderError:
        logger.info("intent_chat: provider failed; graceful fallback")
        return fallback

    try:
        parsed = json.loads(_strip_fence(raw))
    except (json.JSONDecodeError, ValueError):
        logger.info("intent_chat: non-JSON model output; graceful fallback")
        return fallback
    if not isinstance(parsed, dict) or not isinstance(parsed.get("reply"), str):
        return fallback

    reply = parsed["reply"].strip()
    if extract:
        reply = reply_for_extract(reply)
    # `answered` marks a reply the model wrote; the fallback carries none, so a
    # caller that charges for a turn never charges a canned one.
    return {"reply": reply, "proposed_diff": _coerce_diff(parsed.get("proposed_diff")), "answered": True}


def _coerce_diff(diff: Any) -> dict[str, Any] | None:
    if not isinstance(diff, dict):
        return None

    def _titles(key: str) -> list[str]:
        raw = diff.get(key)
        return [s.strip() for s in raw if isinstance(s, str) and s.strip()][:MAX_TARGET_ROLES] if isinstance(raw, list) else []

    def _scalar(key: str, allowed: set[str] | None = None) -> str | None:
        v = diff.get(key)
        if not isinstance(v, str) or not v.strip():
            return None
        s = v.strip()
        return s if (allowed is None or s.lower() in allowed) else None

    coerced = {
        "add_roles": _titles("add_roles"),
        "remove_roles": _titles("remove_roles"),
        "locations": _titles("locations"),
        "seniority": (_scalar("seniority", {"intern", "entry", "mid", "senior", "lead", "executive"}) or "").lower() or None,
        "work_mode": (_scalar("work_mode", {"remote", "hybrid", "onsite"}) or "").lower() or None,
        "salary": _scalar("salary"),
        # The three the pre-flight form asks for and most people cannot answer
        # cold. Without them a conversation could fill only two of the modal's five
        # editable rows, which is not "tell Myro what you want" — it is a filter
        # tweak wearing that label.
        "deal_breakers": _titles("deal_breakers"),
        "career_goal": _scalar("career_goal"),
        "superpower": _scalar("superpower"),
        # A SECOND SEARCH, not a second way of saying the first. 88 of 106 users
        # with a target set exactly one role title, and most of the 18 who set
        # more said one intent three ways — so the default here is None and the
        # prompt says "when in doubt it is one search". Proposed only; a track
        # is never created because somebody typed a sentence.
        "second_search": _second_search(diff.get("second_search")),
    }
    # A diff with nothing actionable is not a diff.
    if not any(coerced.values()):
        return None
    return coerced


def _second_search(raw: Any) -> dict[str, Any] | None:
    """`{label, role_titles}` or nothing.

    A track is the user's own words, never a taxonomy key: 40 hand-verified
    matches for one candidate spread across 31 distinct `role_family` values,
    only 11 of them in the eight a human would call consulting or marketing. So
    this carries a label and titles and nothing derived.
    """
    if not isinstance(raw, dict):
        return None
    label = str(raw.get("label") or "").strip()
    titles = raw.get("role_titles")
    titles = [s.strip() for s in titles if isinstance(s, str) and s.strip()][:MAX_TARGET_ROLES] if isinstance(titles, list) else []
    if not label or not titles:
        return None
    return {"label": label[:80], "role_titles": titles}
