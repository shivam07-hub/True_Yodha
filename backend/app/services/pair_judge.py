"""Batched pair judging, shared by role dedup and story identity.

Both ask one judgment-lane call to rule on N (A, B) pairs and read back one
verdict per pair. Each caller owns its prompt and its verdict words; the pair
key, the message shape and the reading rule live here once.
"""
from __future__ import annotations

import json
from collections.abc import Collection

Pair = tuple[str, str]


def pair_key(a: str, b: str) -> Pair:
    """Normalized (min, max): one row per pair regardless of direction."""
    return (a, b) if a < b else (b, a)


def judge_messages(system: str, pair_texts: list[tuple[str, str]]) -> list[dict[str, str]]:
    blocks = [f"PAIR {i}\nA: {a}\nB: {b}" for i, (a, b) in enumerate(pair_texts)]
    return [
        {"role": "system", "content": system},
        {"role": "user", "content": "\n\n".join(blocks)},
    ]


def parse_verdicts(raw: str, n: int, allowed: Collection[str]) -> list[str | None]:
    """Per-pair verdicts. None where the answer is missing, malformed or not in
    `allowed`: the pair is judged again next run, never stamped with a guess.
    Defaulting to 'different' is how 47 unanswered pairs became 47 permanent
    verdicts."""
    verdicts: list[str | None] = [None] * n
    text = (raw or "").strip()
    start, end = text.find("["), text.rfind("]")
    if start == -1 or end <= start:
        return verdicts
    try:
        items = json.loads(text[start:end + 1])
    except (ValueError, TypeError):
        return verdicts
    if not isinstance(items, list):
        return verdicts
    for item in items:
        if not isinstance(item, dict):
            continue
        idx, verdict = item.get("index"), str(item.get("verdict") or "").lower()
        if isinstance(idx, int) and 0 <= idx < n and verdict in allowed:
            verdicts[idx] = verdict
    return verdicts
