"""Gap-driven rewrite session planner — the honest "Close gaps with Mentor" loop.

Turns a job's skill-gap + the user's CV bullets + practice-proven levels into a
session plan. A gap is one of three things and gets the one honest action:

  • latent  (level 0, evidence IS in a bullet)  → surface: rewrite that host bullet
  • absent  (level 0, no evidence)              → practice (never fabricate)
  • shallow (level ≥1, below required)          → surface ONE notch (if the user can
                                                   evidence it) + practice for the rest

Plus the flywheel: when practice has proven a level above what the CV shows
(`skill_assessed_level > matched_level`), offer to surface the CV up to the proven
level — a level proven in practice becomes citable evidence.

This module is PURE (no DB, no LLM). The router fetches inputs, runs the LLM
classification (only `level 0` gaps need it), and calls these functions. The
LLM only ever PROPOSES latent/absent; the user confirms in the card before any
rewrite, and the no-fabrication guard in cv_rewrite still governs the rewrite.

Spec: memory/project_gap_driven_rewrite_session.md (GRILL-LOCKED 2026-06-23).
"""
from __future__ import annotations

import json
import logging
import re
from typing import Any

from app.services.job_matcher import is_levelled_skill
from app.services.posting_sections import read_posting

logger = logging.getLogger(__name__)

# Default count of actionable cards (host-bullet + below-level) the session walks
# in one sitting before "continue" reveals the rest (Q4 — top-5 by priority).
DEFAULT_TOP_N = 5

_CLASSIFY_SYSTEM = (
    "You are a precise CV analyst. For each target skill, decide whether the "
    "candidate's experience bullets already contain genuine EVIDENCE of that skill, "
    "even if the bullet never names it (e.g. 'managed delivery across two teams' is "
    "evidence of 'Sprint Planning'). Verdicts:\n"
    "  • 'latent'  — real evidence is present; cite the single best host bullet index.\n"
    "  • 'absent'  — no genuine evidence in any bullet.\n"
    "NEVER guess 'latent' to be helpful — only on evidence you can point to. When in "
    "doubt, answer 'absent'. Reply ONLY with JSON: "
    '{"classifications":[{"skill":"<key>","verdict":"latent|absent","host_bullet":<index|null>}]}'
)


def build_gap_items(
    job_skills: list[dict[str, Any]],
    user_skill_map: dict[str, int],
) -> list[dict[str, Any]]:
    """Build gap dicts from a job's required skills + the user's level map, sorted
    by priority (missing-primary → below-primary → missing-secondary → below-…).
    Mirrors the canonical sort in routers/cv/detail.py:get_skill_gap; assemble_plan
    relies on this order for top-N selection."""
    items: list[dict[str, Any]] = []
    for skill in job_skills:
        if not is_levelled_skill(skill):
            continue
        key = skill["taxonomy_key"]
        user_level = user_skill_map.get(key.lower()) or 0
        required_level = skill["required_level"]
        items.append({
            "skill": key,
            "is_primary": bool(skill["is_primary"]),
            "user_level": user_level,
            "required_level": required_level,
            "missing": user_level < required_level,
        })
    items.sort(key=lambda g: (
        0 if (g["is_primary"] and g["user_level"] == 0) else
        1 if (g["is_primary"] and g["missing"]) else
        2 if (not g["is_primary"] and g["user_level"] == 0) else
        3 if (not g["is_primary"] and g["missing"]) else 4
    ))
    return items


def build_classify_messages(
    zero_level_skills: list[dict[str, str]],
    bullets: list[dict[str, Any]],
) -> list[dict[str, str]]:
    """Prompt the model to tag each `level 0` gap latent/absent + cite a host bullet."""
    skill_lines = "\n".join(
        f"- {s['skill']}: {s.get('display_name') or s['skill']}" for s in zero_level_skills
    )
    bullet_lines = "\n".join(f"[{i}] {b['text']}" for i, b in enumerate(bullets)) or "(no bullets)"
    user = (
        f"Target skills:\n{skill_lines}\n\n"
        f"Experience bullets (index in brackets):\n{bullet_lines}"
    )
    return [
        {"role": "system", "content": _CLASSIFY_SYSTEM},
        {"role": "user", "content": user},
    ]


def parse_classification(
    raw: str | None,
    valid_skills: set[str],
    n_bullets: int,
) -> dict[str, tuple[str, int | None]]:
    """Defensive parse of the classify reply → {skill: (verdict, host_bullet_index)}.

    Fail-safe to HONEST: anything we can't read cleanly — unparseable JSON, a
    latent verdict with a missing/out-of-range host, an unknown skill — never
    surfaces a skill we can't ground. Unreadable skills default to absent.
    """
    out: dict[str, tuple[str, int | None]] = {}
    data: Any = None
    if raw:
        try:
            data = json.loads(_extract_json(raw))
        except (json.JSONDecodeError, ValueError):
            data = None

    items = (data or {}).get("classifications") if isinstance(data, dict) else None
    if isinstance(items, list):
        for item in items:
            if not isinstance(item, dict):
                continue
            skill = str(item.get("skill") or "").strip()
            if skill not in valid_skills:
                continue
            verdict = str(item.get("verdict") or "").strip().lower()
            host = item.get("host_bullet")
            if verdict == "latent" and isinstance(host, int) and 0 <= host < n_bullets:
                out[skill] = ("latent", host)
            else:
                out[skill] = ("absent", None)

    # Any zero-level skill the model didn't address → honest default: absent.
    for skill in valid_skills:
        out.setdefault(skill, ("absent", None))
    return out


def _extract_json(raw: str) -> str:
    """Pull the first {...} object out of a reply (models sometimes wrap in prose)."""
    match = re.search(r"\{.*\}", raw, re.DOTALL)
    return match.group(0) if match else raw


def _host_dict(bullet: dict[str, Any] | None) -> dict[str, Any] | None:
    """Shape a located host bullet into the card/offer `host` contract (or None)."""
    if not bullet:
        return None
    return {
        "section": bullet["section"],
        "item_index": bullet["item_index"],
        "bullet_index": bullet["bullet_index"],
        "bullet_text": bullet["text"],
    }


_STOP_WORDS = frozenset({
    "and", "for", "the", "with", "from", "into", "that", "this", "your", "our",
    "skills", "skill", "using", "based", "level", "work", "working",
})
_SECTION_WEIGHT = {"requirements": 3, "role": 2, "preferred": 2, "company": 0}
_EXCERPT_MAX_CHARS = 280


def _clean_excerpt(text: str, terms: list[str]) -> str:
    """Trim an overly long flattened JD line around the matched term so the card
    quotes the actual ask cleanly without dumping a whole wall of prose."""
    cleaned = " ".join((text or "").split()).strip()
    if len(cleaned) <= _EXCERPT_MAX_CHARS:
        return cleaned
    lower = cleaned.lower()
    hit = -1
    for term in terms:
        pos = lower.find(term.lower())
        if pos != -1:
            hit = pos
            break
    if hit == -1:
        return cleaned[: _EXCERPT_MAX_CHARS - 1].rstrip() + "…"
    start = max(0, hit - 90)
    end = min(len(cleaned), start + _EXCERPT_MAX_CHARS)
    if start > 0:
        space = cleaned.find(" ", start)
        if 0 < space < hit:
            start = space + 1
    if end < len(cleaned):
        space = cleaned.rfind(" ", hit, end)
        if space > hit:
            end = space
    prefix = "…" if start > 0 else ""
    suffix = "…" if end < len(cleaned) else ""
    return f"{prefix}{cleaned[start:end].strip()}{suffix}"


def extract_jd_excerpts(
    jd_text: str | None,
    skill_names: list[str],
    *,
    max_excerpts: int = 2,
) -> list[str]:
    """Pull the verbatim JD sentence(s) that ask for `skill_names`, ranking exact
    phrase hits in requirements/role sections above partial word matches and
    ignoring company About-us boilerplate whenever role text matches."""
    if not jd_text or not jd_text.strip() or not skill_names:
        return []
    phrases = [s.strip() for s in skill_names if s and s.strip()]
    if not phrases:
        return []

    sections = read_posting(jd_text)
    if not sections:
        return []

    exact_patterns = [
        (p, re.compile(rf"(?<!\w){re.escape(p)}(?!\w)", re.IGNORECASE))
        for p in phrases
    ]
    token_groups: list[tuple[str, list[re.Pattern[str]]]] = []
    for p in phrases:
        tokens = [
            t for t in re.findall(r"[A-Za-z0-9+#.-]{3,}", p.lower())
            if t not in _STOP_WORDS
        ]
        if tokens:
            token_groups.append((
                p,
                [re.compile(rf"(?<!\w){re.escape(t)}(?!\w)", re.IGNORECASE) for t in tokens],
            ))

    scored: list[tuple[int, int, str, list[str]]] = []
    for idx, sec in enumerate(sections):
        text = sec.text.strip()
        if len(text) < 12:
            continue
        sec_weight = _SECTION_WEIGHT.get(sec.kind, 1)
        exact_hits = [p for p, pat in exact_patterns if pat.search(text)]
        if exact_hits:
            score = 100 * len(exact_hits) + sec_weight * 10
            scored.append((score, -idx, text, exact_hits))
            continue
        # Partial token match only when ALL meaningful words of a multi-word skill
        # (or at least 2 tokens) appear in the same non-company sentence.
        if sec.kind == "company":
            continue
        partial_hits: list[str] = []
        matched_words: list[str] = []
        for p, pats in token_groups:
            hits = [pat.pattern for pat in pats if pat.search(text)]
            if len(pats) >= 2 and len(hits) == len(pats):
                partial_hits.append(p)
                matched_words.extend(re.findall(r"[A-Za-z0-9+#.-]{3,}", p))
        if partial_hits:
            score = 40 * len(partial_hits) + sec_weight * 10
            scored.append((score, -idx, text, matched_words or partial_hits))

    if not scored:
        return []
    scored.sort(key=lambda item: (item[0], item[1]), reverse=True)
    out: list[str] = []
    seen: set[str] = set()
    for _score, _neg_idx, text, terms in scored:
        excerpt = _clean_excerpt(text, terms)
        key = excerpt.lower()
        if key in seen:
            continue
        seen.add(key)
        out.append(excerpt)
        if len(out) >= max_excerpts:
            break
    return out


def assemble_plan(
    gap_items: list[dict[str, Any]],
    bullets: list[dict[str, Any]],
    classification: dict[str, tuple[str, int | None]],
    assessed_levels: dict[str, int],
    display_names: dict[str, str],
    ladder_levels: dict[str, int] | None = None,
    top_n: int = DEFAULT_TOP_N,
    job_description: str | None = None,
) -> dict[str, Any]:
    """Build the honest session plan. `gap_items` must arrive in priority order
    (missing-primary → below-primary → missing-secondary → below-secondary) — that
    order is preserved verbatim into `order` on every card.

    `ladder_levels` is the highest level /practice can actually serve per skill.
    It rides on the cards that route to practice (absent, and shallow) so the UI
    can offer that move ONLY when it exists. Absent → the caller must treat every
    skill as unpractisable, which is the safe direction: an offer we cannot
    honour is worse than a gap stated plainly."""
    ladders = ladder_levels or {}
    host_cards: dict[int, dict[str, Any]] = {}  # host bullet index → card
    below_cards: list[dict[str, Any]] = []
    absent: list[dict[str, Any]] = []
    upgrades: list[dict[str, Any]] = []

    order = 0
    for gap in gap_items:
        if not gap.get("missing"):
            continue
        skill = gap["skill"]
        name = display_names.get(skill, skill)
        current = int(gap.get("user_level") or 0)
        required = int(gap.get("required_level") or 0)

        # The classify pass locates a single host bullet for any missing skill with
        # genuine evidence (latent verdict). Resolve it once — the upgrade offer and
        # the below-level card both surface onto it; no host → practice-only.
        verdict, host = classification.get(skill, ("absent", None))
        host_bullet = bullets[host] if (verdict == "latent" and host is not None) else None

        # Flywheel: practice proved a level the CV doesn't show yet → offer upgrade.
        # Carry the located host so the closing panel can claim it one-tap; without a
        # host (no CV evidence yet) the offer routes to practice to build the proof.
        proven = int(assessed_levels.get(skill, 0) or 0)
        if proven > current:
            upgrades.append({
                "skill": skill, "display_name": name,
                "from_level": current, "to_level": min(proven, required),
                "host": _host_dict(host_bullet),
                "ladder_max_level": int(ladders.get(skill, 0) or 0),
            })

        if current == 0:
            if verdict == "latent" and host is not None:
                card = host_cards.get(host)
                if card is None:
                    b = bullets[host]
                    card = host_cards[host] = {
                        "order": order,
                        "section": b["section"],
                        "item_index": b["item_index"],
                        "bullet_index": b["bullet_index"],
                        "bullet_text": b["text"],
                        "skills": [],
                    }
                    order += 1
                card["skills"].append({"skill": skill, "display_name": name})
            else:
                absent.append({
                    "skill": skill, "display_name": name,
                    "is_primary": bool(gap.get("is_primary")),
                    "required_level": required,
                    "ladder_max_level": int(ladders.get(skill, 0) or 0),
                })
        else:
            # Shallow: surface ONE notch (capped at required), earn the rest in practice.
            # The skill is already on the CV, so a host bullet exists — the classify
            # pass locates it so the card can offer the one-notch surface. No host →
            # practice-only (the user earns the level in a Prep room, flywheel does the rest).
            below_cards.append({
                "order": order,
                "skill": skill, "display_name": name,
                "current_level": current, "required_level": required,
                "surface_to": min(current + 1, required),
                "is_primary": bool(gap.get("is_primary")),
                "host": _host_dict(host_bullet),
                "ladder_max_level": int(ladders.get(skill, 0) or 0),
                "jd_excerpts": extract_jd_excerpts(job_description, [name, skill]),
            })
            order += 1

    host_list = sorted(host_cards.values(), key=lambda c: c["order"])
    for card in host_list:
        card["jd_excerpts"] = extract_jd_excerpts(
            job_description,
            [s["display_name"] for s in card["skills"]],
        )
    total_actionable = len(host_list) + len(below_cards)
    shown = min(top_n, total_actionable)
    return {
        "host_bullet_cards": host_list,
        "below_level_cards": below_cards,
        "absent_skills": absent,
        "upgrade_offers": upgrades,
        "total_actionable": total_actionable,
        "shown": shown,
        "remaining": max(0, total_actionable - shown),
    }
