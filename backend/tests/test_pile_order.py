"""T3 Pile Order & Meaning Adapter tests (#75).

Verifies:
- Reciprocal-rank fusion combines title rank and meaning rank (Decision 5)
- Jobs without a meaning vector take their title rank alone and tie-break behind
  real descriptions, then freshness
- Swappable MeaningAdapter protocol (AnchorCentroidAdapter + NomicQueryAdapter)
  fails soft to `{}` without raising
- Replay metrics (`precision_at_k`, `recall_at_k`) are exact
"""
from __future__ import annotations

from typing import Any

from app.services.matching import pile_order
from app.services.matching.meaning_adapter import (
    AnchorCentroidAdapter,
    NomicQueryAdapter,
    build_direction_query_text,
)
from app.services.matching.pile import TitleScanHit
from tests.supabase_fake import InMemorySupabase


def _hit(
    job_id: str,
    title_rank: int,
    *,
    has_jd: bool = True,
    verified: str = "2026-12-12T10:00:00+00:00",
) -> TitleScanHit:
    return TitleScanHit(
        job_id=job_id,
        company_name="Co",
        title_score=2.5,
        hit_count=1,
        boosted=True,
        has_jd=has_jd,
        last_verified_live_at=verified,
        title_rank=title_rank,
    )


def test_fusion_lifts_strong_both_over_single_signal_winners() -> None:
    hits = [
        _hit("title-only-star", 1),
        _hit("balanced-winner", 3),
        _hit("meaning-only-star", 40),
    ]
    meaning = {
        "meaning-only-star": 1,
        "balanced-winner": 2,
        "title-only-star": 200,
    }
    fused = pile_order.fuse_ranks(hits, meaning, k=60)
    assert fused[0].job_id == "balanced-winner"
    assert fused[0].title_rank == 3
    assert fused[0].meaning_rank == 2


def test_unvectorized_job_takes_title_rank_alone_and_real_jd_wins_tie() -> None:
    hits = [
        _hit("no-vec-title-only", 1, has_jd=False, verified="2026-12-12T12:00:00+00:00"),
        _hit("vec-real-jd", 1, has_jd=True, verified="2026-12-10T12:00:00+00:00"),
    ]
    meaning = {"vec-real-jd": 1}
    # Default (scale_unvectorized=False): unvectorized job gets title_weight / (k + title_rank) alone.
    fused_default = pile_order.fuse_ranks(hits, meaning)
    assert [f.job_id for f in fused_default] == ["vec-real-jd", "no-vec-title-only"]
    assert fused_default[1].meaning_rank is None
    assert fused_default[1].fused_score < fused_default[0].fused_score

    # Even on an exact score tie, real description beats title-only.
    fused_tie = pile_order.fuse_ranks(hits, meaning, k=60, scale_unvectorized=True)
    assert [f.job_id for f in fused_tie] == ["vec-real-jd", "no-vec-title-only"]


def test_fusion_tie_breaks_freshness_then_job_id() -> None:
    hits = [
        _hit("j-old", 5, has_jd=True, verified="2026-12-01T00:00:00+00:00"),
        _hit("j-new-b", 5, has_jd=True, verified="2026-12-12T00:00:00+00:00"),
        _hit("j-new-a", 5, has_jd=True, verified="2026-12-12T00:00:00+00:00"),
    ]
    fused = pile_order.fuse_ranks(hits, {"j-old": 5, "j-new-b": 5, "j-new-a": 5}, k=60)
    assert [f.job_id for f in fused] == ["j-new-a", "j-new-b", "j-old"]


def test_anchor_centroid_adapter_calls_rpc_and_ranks_by_similarity() -> None:
    db = InMemorySupabase(
        rpcs={
            "meaning_rank_from_anchors": [
                {"job_id": "j2", "similarity": 0.91},
                {"job_id": "j1", "similarity": 0.72},
            ]
        }
    )
    adapter = AnchorCentroidAdapter(anchor_count=2)
    ranks = adapter.rank_candidates(db, {}, [_hit("j1", 1), _hit("j2", 2)])
    assert ranks == {"j2": 1, "j1": 2}
    rpc_name, params = db.rpc_calls[0]
    assert rpc_name == "meaning_rank_from_anchors"
    assert params["p_anchor_job_ids"] == ["j1", "j2"]
    assert params["p_candidate_job_ids"] == ["j1", "j2"]


def test_nomic_adapter_with_precomputed_vector_and_fail_soft_without_endpoint() -> None:
    db = InMemorySupabase(
        rpcs={
            "meaning_rank_candidates": [
                {"job_id": "j2", "similarity": 0.88},
                {"job_id": "j1", "similarity": 0.65},
            ]
        }
    )
    adapter = NomicQueryAdapter(query_vector=[0.1] * 768)
    ranks = adapter.rank_candidates(
        db,
        {"target_role_titles": ["Partner Manager"]},
        [_hit("j1", 1), _hit("j2", 2)],
    )
    assert ranks == {"j2": 1, "j1": 2}
    assert db.rpc_calls[0][0] == "meaning_rank_candidates"

    # Without endpoint or vector, degrades cleanly to empty dict (title rank alone).
    offline = NomicQueryAdapter(base_url="")
    assert offline.rank_candidates(db, {"target_role_titles": ["Partner Manager"]}, [_hit("j1", 1)]) == {}


def test_meaning_adapter_fails_soft_on_rpc_error() -> None:
    class _BrokenDb:
        def rpc(self, *_a: Any, **_kw: Any) -> Any:
            raise RuntimeError("db timeout")

    assert AnchorCentroidAdapter().rank_candidates(_BrokenDb(), {}, [_hit("j1", 1)]) == {}


def test_build_direction_query_text_uses_nomic_prefix() -> None:
    text = build_direction_query_text(
        {"target_role_titles": ["GTM Strategy", "Partner Manager"], "target_seniority": "senior"}
    )
    assert text.startswith("search_query: ")
    assert "GTM Strategy" in text
    assert "senior" in text


def test_replay_precision_and_recall_metrics() -> None:
    ordered = ["g1", "b1", "g2", "unjudged", "b2", "g3"]
    good = {"g1", "g2", "g3", "g4-missed"}
    judged = {"g1", "b1", "g2", "b2", "g3", "g4-missed"}
    assert pile_order.precision_at_k(ordered, good, judged, 3) == 2 / 3
    assert pile_order.recall_at_k(ordered, good, 4) == 2 / 4
