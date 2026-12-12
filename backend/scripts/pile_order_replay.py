"""T3 Offline Replay Harness (#75) — the permanent gate for Pile ordering.

Races four orderings head-to-head on stored verdicts of 10+ real directions
(zero extra judge calls; strictly anonymized — never prints any person's name,
email, saved jobs, or user ID):

  1. `live_pile`    — today's SQL baseline
  2. `title_only`   — Title Filter phrase + seniority boost rank
  3. `meaning_only` — Meaning Adapter cosine similarity rank
  4. `fused`        — Reciprocal-Rank Fusion of Title Rank + Meaning Rank

Metrics reported per direction and macro-averaged across all directions:
  - P@15       share of the first 15 judged roles in the pile that clear 3.5
  - P@50       share of the first 50 judged roles in the pile that clear 3.5
  - Recall@100 share of known 3.5+ roles that land in the first 100 pile spots

Run from repo root:
    PYTHONPATH=backend backend/.venv/bin/python backend/scripts/pile_order_replay.py --limit 15
    PYTHONPATH=backend backend/.venv/bin/python backend/scripts/pile_order_replay.py --limit 15 --tune
"""
from __future__ import annotations

import argparse
import asyncio
import json
import os
import sys
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from app.config import settings
from app.database import get_supabase_admin
from app.repositories import live_list
from app.repositories.jobs import JobsRepository
from app.services import direction, onboarding_service
from app.services.job_eligibility import person_year_span
from app.services.llm_provider import LLMProvider, _GROQ_BASE, _make_client, get_judgment_provider
from app.services.matching import pile, pile_order, published_list, targeting, title_filter
from app.services.matching.meaning_adapter import AnchorCentroidAdapter, MeaningAdapter, NomicQueryAdapter
from app.services.matching.pile import TitleScanHit


def _replay_judge_provider() -> LLMProvider:
    """Free-only replay drafter (never bills OpenRouter): tries Groq's free
    judgment models across separate TPM buckets so offline replays never stall
    on prod's gpt-oss-120b rate limit."""
    if settings.groq_api_key:
        client = _make_client(settings.groq_api_key, _GROQ_BASE)
        return LLMProvider([
            (client, "qwen/qwen3.8-27b", None),
            (client, "openai/gpt-oss-20b", {"reasoning_effort": "low"}),
            (client, "openai/gpt-oss-120b", {"reasoning_effort": "low"}),
        ])
    return get_judgment_provider()


@dataclass
class DirectionCase:
    label: str
    profile: dict[str, Any]
    judged_all: set[str]
    judged_good: set[str]
    live_pile_ids: list[str]
    title_hits: list[TitleScanHit]
    meaning_ranks: dict[str, int]
    scan_ms: float
    meaning_ms: float


def _load_real_directions(
    db: Any,
    *,
    min_verdicts: int = 30,
    min_good: int = 5,
    limit: int = 15,
) -> list[tuple[str, dict[str, Any], set[str], set[str]]]:
    """Fetch anonymized real directions with sufficient live stored verdicts."""
    profiles = (
        db.table("user_profiles")
        .select(
            "id, target_roles, target_role_titles, target_seniority, "
            "years_experience, target_location_countries, deal_breakers, "
            "is_test_account, last_match_run_at"
        )
        .not_.is_("last_match_run_at", "null")
        .execute()
    ).data or []
    # Fetch stored verdicts for matched real users (capped at 60 most-recent
    # matched profiles to keep startup under ~5s while easily finding 15+ cases).
    profiles.sort(key=lambda p: str(p.get("last_match_run_at") or ""), reverse=True)
    real_items: list[tuple[str, dict[str, Any]]] = []
    for prof in profiles:
        if prof.get("is_test_account"):
            continue
        if direction.of(prof).is_set:
            real_items.append((str(prof["id"]), prof))
        if len(real_items) >= max(limit * 8, 120):
            break

    repo = JobsRepository(db, db)
    provisional: list[tuple[str, dict[str, Any], set[str], set[str]]] = []
    all_job_ids: set[str] = set()
    for uid, prof in real_items:
        rows = (
            db.table("user_job_matches")
            .select("job_id, overall_score, recommendation, eval_context_hash")
            .eq("user_id", uid)
            .not_.is_("overall_score", "null")
            .limit(1000)
            .execute()
        ).data or []
        if len(rows) < min_verdicts:
            continue
        # Filter to verdicts judged under the person's CURRENT targeting context
        # so an old direction's verdicts never pollute replay of their current one.
        full_prof = targeting.for_currency(repo, uid).ranking_profile()
        full_prof["baseline_version_id"] = repo.get_latest_baseline_id(uid)
        cur_ctx = onboarding_service.eval_context_key(full_prof)
        cur_rows = [r for r in rows if r.get("eval_context_hash") == cur_ctx]
        if len(cur_rows) < min_verdicts:
            continue
        good_raw = {
            str(r["job_id"])
            for r in cur_rows
            if published_list.worth_showing(r.get("overall_score"), r.get("recommendation"))
        }
        if len(good_raw) < min_good:
            continue
        all_ids = {str(r["job_id"]) for r in cur_rows if r.get("job_id")}
        all_job_ids.update(all_ids)
        provisional.append((uid, full_prof, all_ids, good_raw))
        if len(provisional) >= limit + 5:
            break

    live_ids: set[str] = set()
    id_list = sorted(all_job_ids)
    for start in range(0, len(id_list), 200):
        chunk = id_list[start : start + 200]
        jrows = (
            db.table("jobs")
            .select("job_id")
            .in_("job_id", chunk)
            .eq("is_active", True)
            .eq("listing_confidence", "active")
            .execute()
        ).data or []
        live_ids.update(str(r["job_id"]) for r in jrows if r.get("job_id"))

    candidates: list[tuple[str, dict[str, Any], set[str], set[str]]] = []
    for uid, prof, all_ids, good_raw in provisional:
        judged_all = all_ids & live_ids
        judged_good = good_raw & live_ids
        if len(judged_all) >= min_verdicts and len(judged_good) >= min_good:
            candidates.append((uid, prof, judged_all, judged_good))

    candidates.sort(key=lambda item: (-len(item[3]), -len(item[2])))
    return candidates[:limit]


def _load_or_draft_filter(
    prof: dict[str, Any],
    *,
    cache_path: Path | None,
    use_judge: bool,
    sleep_seconds: float = 0.0,
) -> title_filter.TitleFilter:
    """Draft the direction's real T1 TitleFilter via the free judgment lane
    (never OpenRouter, never mutates DB). Optionally caches by anonymized
    `direction_hash` in a local scratch file so tuning sweeps cost 0 calls."""
    dhash = title_filter.direction_hash(prof)
    cache: dict[str, Any] = {}
    if cache_path and cache_path.exists():
        try:
            cache = json.loads(cache_path.read_text(encoding="utf-8"))
        except Exception:  # noqa: BLE001
            cache = {}
    if dhash in cache:
        row = cache[dhash]
        return title_filter.TitleFilter(
            positive=title_filter.normalize_phrases(row.get("positive") or []),
            negative=title_filter.normalize_phrases(row.get("negative") or []),
            seniority_boost=title_filter.normalize_phrases(row.get("seniority_boost") or []),
            direction_hash=dhash,
            source="judge",
            model=row.get("model"),
        )
    if use_judge:
        if sleep_seconds > 0:
            time.sleep(sleep_seconds)
        tf = asyncio.run(title_filter.draft_with_judge(prof, provider=_replay_judge_provider()))
        if tf.source == "judge" and cache_path is not None:
            cache[dhash] = {
                "positive": list(tf.positive),
                "negative": list(tf.negative),
                "seniority_boost": list(tf.seniority_boost),
                "model": tf.model,
            }
            cache_path.parent.mkdir(parents=True, exist_ok=True)
            cache_path.write_text(json.dumps(cache, indent=2), encoding="utf-8")
        return tf
    return title_filter.fallback_for(prof)


def _evaluate_order(
    ordered_ids: list[str], judged_good: set[str], judged_all: set[str]
) -> tuple[float, float, float]:
    p15 = pile_order.precision_at_k(ordered_ids, judged_good, judged_all, 15) or 0.0
    p50 = pile_order.precision_at_k(ordered_ids, judged_good, judged_all, 50) or 0.0
    r100 = pile_order.recall_at_k(ordered_ids, judged_good, 100) or 0.0
    return p15, p50, r100


def _score_cases(
    cases: list[DirectionCase],
    *,
    k: int,
    title_weight: float,
    meaning_weight: float,
    scale_unvectorized: bool,
) -> dict[str, tuple[float, float, float]]:
    totals: dict[str, list[tuple[float, float, float]]] = {
        "live_pile": [],
        "title_only": [],
        "meaning_only": [],
        "fused": [],
    }
    for case in cases:
        title_ids = [h.job_id for h in case.title_hits]
        # Meaning-only orders vectorized survivors by meaning_rank, then unvectorized by title_rank.
        meaning_sorted = sorted(
            case.title_hits,
            key=lambda h: (
                0 if h.job_id in case.meaning_ranks else 1,
                case.meaning_ranks.get(h.job_id, 10**9),
                h.title_rank,
            ),
        )
        meaning_ids = [h.job_id for h in meaning_sorted]
        fused_hits = pile_order.fuse_ranks(
            case.title_hits,
            case.meaning_ranks,
            k=k,
            title_weight=title_weight,
            meaning_weight=meaning_weight,
            scale_unvectorized=scale_unvectorized,
        )
        fused_ids = [h.job_id for h in fused_hits]

        totals["live_pile"].append(_evaluate_order(case.live_pile_ids, case.judged_good, case.judged_all))
        totals["title_only"].append(_evaluate_order(title_ids, case.judged_good, case.judged_all))
        totals["meaning_only"].append(_evaluate_order(meaning_ids, case.judged_good, case.judged_all))
        totals["fused"].append(_evaluate_order(fused_ids, case.judged_good, case.judged_all))

    out: dict[str, tuple[float, float, float]] = {}
    for name, vals in totals.items():
        n = max(1, len(vals))
        out[name] = (
            sum(v[0] for v in vals) / n,
            sum(v[1] for v in vals) / n,
            sum(v[2] for v in vals) / n,
        )
    return out


def main() -> int:
    parser = argparse.ArgumentParser(description="T3 Pile order offline replay across real directions")
    parser.add_argument("--limit", type=int, default=15, help="Max real directions to replay (>=10)")
    parser.add_argument("--min-verdicts", type=int, default=30)
    parser.add_argument("--min-good", type=int, default=5)
    parser.add_argument("--k", type=int, default=pile_order.FUSION_K)
    parser.add_argument("--title-weight", type=float, default=pile_order.TITLE_WEIGHT)
    parser.add_argument("--meaning-weight", type=float, default=pile_order.MEANING_WEIGHT)
    parser.add_argument("--adapter", choices=["anchor", "nomic"], default="anchor")
    parser.add_argument("--no-judge", action="store_true", help="Skip judge TitleFilter drafting")
    parser.add_argument(
        "--cache",
        type=Path,
        default=Path("/tmp/myro_t3_replay_filters.json"),
        help="Local anonymized cache keyed by direction_hash (outside repo)",
    )
    parser.add_argument("--sleep", type=float, default=1.5, help="Pause between uncached judge calls")
    parser.add_argument("--tune", action="store_true", help="Sweep (k, title_weight, meaning_weight)")
    args = parser.parse_args()

    db = get_supabase_admin()
    adapter: MeaningAdapter = (
        NomicQueryAdapter(base_url=os.getenv("LM_STUDIO_EMBED_URL", "http://127.0.0.1:1234/v1"))
        if args.adapter == "nomic"
        else AnchorCentroidAdapter()
    )

    raw_cases = _load_real_directions(
        db, min_verdicts=args.min_verdicts, min_good=args.min_good, limit=args.limit
    )
    print(f"Loaded {len(raw_cases)} anonymized real directions (adapter={adapter.name}).")
    if len(raw_cases) < 10:
        print("FAIL: need at least 10 real directions with stored verdicts.")
        return 1

    cases: list[DirectionCase] = []
    for idx, (_uid, prof, judged_all, judged_good) in enumerate(raw_cases, start=1):
        aim = direction.of(prof)
        countries = prof.get("target_location_countries") or None
        span = person_year_span(prof)
        lp_ids = live_list.pile_page(
            db,
            list(aim.families),
            titles=targeting.keywords(prof),
            countries=countries,
            year_span=span,
            limit=1000,
        )
        tf = _load_or_draft_filter(
            prof,
            cache_path=args.cache,
            use_judge=not args.no_judge,
            sleep_seconds=args.sleep,
        )
        t0 = time.perf_counter()
        hits = pile.scan_titles(db, tf, countries=countries, year_span=span)
        scan_ms = (time.perf_counter() - t0) * 1000.0
        t1 = time.perf_counter()
        meaning_ranks = adapter.rank_candidates(db, prof, hits)
        meaning_ms = (time.perf_counter() - t1) * 1000.0
        hit_ids = {h.job_id for h in hits}
        good_in_scan = len(judged_good & hit_ids)
        good_in_lp = len(judged_good & set(lp_ids))

        cases.append(
            DirectionCase(
                label=f"dir-{idx:02d}",
                profile=prof,
                judged_all=judged_all,
                judged_good=judged_good,
                live_pile_ids=lp_ids,
                title_hits=hits,
                meaning_ranks=meaning_ranks,
                scan_ms=scan_ms,
                meaning_ms=meaning_ms,
            )
        )
        print(
            f"  dir-{idx:02d}: judged={len(judged_all)} good={len(judged_good)} "
            f"(in_lp={good_in_lp} in_scan={good_in_scan}) "
            f"tf={tf.source}({len(tf.positive)}+/{len(tf.negative)}-) "
            f"live_pile={len(lp_ids)} title_scan={len(hits)} vec={len(meaning_ranks)} "
            f"scan={scan_ms:.0f}ms meaning={meaning_ms:.0f}ms"
        )

    if args.tune:
        print("\nTuning sweep (k, title_weight, meaning_weight, scale_unvec):")
        for k in (20, 40, 60, 100):
            for tw, mw in ((1.0, 1.0), (1.0, 1.5), (1.5, 1.0), (0.7, 1.3), (1.3, 0.7)):
                for scale in (True, False):
                    res = _score_cases(cases, k=k, title_weight=tw, meaning_weight=mw, scale_unvectorized=scale)
                    f = res["fused"]
                    print(
                        f"  k={k:3d} tw={tw:.1f} mw={mw:.1f} scale={str(scale):5s} "
                        f"-> P@15={f[0]:.3f} P@50={f[1]:.3f} R@100={f[2]:.3f}"
                    )

    summary = _score_cases(
        cases,
        k=args.k,
        title_weight=args.title_weight,
        meaning_weight=args.meaning_weight,
        scale_unvectorized=pile_order.SCALE_UNVECTORIZED,
    )
    print("\n=== Macro-Average Across Real Directions ===")
    print(f"{'Order':14s} {'P@15':>8s} {'P@50':>8s} {'Recall@100':>12s}")
    for name in ("live_pile", "title_only", "meaning_only", "fused"):
        p15, p50, r100 = summary[name]
        print(f"{name:14s} {p15:8.1%} {p50:8.1%} {r100:12.1%}")

    fused = summary["fused"]
    beats_all = all(
        (fused[0] >= summary[base][0] and fused[1] >= summary[base][1] and fused[2] >= summary[base][2])
        and (fused[0] > summary[base][0] or fused[1] > summary[base][1] or fused[2] > summary[base][2])
        for base in ("live_pile", "title_only", "meaning_only")
    )
    print(f"\nGate (fused beats live_pile, title_only, meaning_only): {'PASS' if beats_all else 'FAIL'}")
    return 0 if beats_all else 2


if __name__ == "__main__":
    sys.exit(main())
