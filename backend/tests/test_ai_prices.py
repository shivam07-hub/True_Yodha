"""#68 P0: no route reaches a paid AI provider without a row in AI_PRICES.

`xp_policy.AI_PRICES` names every route whose endpoint can reach
`llm_provider` or `embeddings`, with what it charges today or why it does not.
These tests hold that table to the code in both directions, and prove the walk
that decides "can reach" catches each way the code hands work to AI.
"""

from __future__ import annotations

import re
import textwrap
from pathlib import Path

import pytest
from fastapi.routing import APIRoute

from app.main import app
from app.services.xp_policy import AI_PRICES, CV_REPLACE_MATCH_COINS, JOB_PASS_COINS, price
from tests.ai_reach_support import SINK, Graph, endpoint_node

BACKEND = Path(__file__).resolve().parents[1]
REPO = BACKEND.parent
CHUNKS_THAT_PRICE = {"P2"}


def _routes() -> dict[str, object]:
    found: dict[str, object] = {}
    for route in app.routes:
        if isinstance(route, APIRoute):
            for method in sorted(route.methods):
                found[f"{method} {route.path}"] = route.endpoint
    return found


def _named() -> dict[str, str]:
    return {route: action for action, row in AI_PRICES.items() for route in row.routes}


def _show(path: list[tuple[str, str]]) -> str:
    return " > ".join("AI" if node == SINK else f"{node[0].rsplit('.', 1)[-1]}:{node[1]}" for node in path)


@pytest.fixture(scope="module")
def graph() -> Graph:
    return Graph(BACKEND)


def test_every_route_that_reaches_ai_has_a_row(graph: Graph) -> None:
    named = _named()
    unpriced = []
    for key, endpoint in sorted(_routes().items()):
        path = graph.path_to_ai(endpoint_node(endpoint))
        if path and key not in named:
            unpriced.append(f"{key}  ({_show(path)})")
    assert not unpriced, (
        "These routes can reach a paid AI provider but have no row in xp_policy.AI_PRICES. "
        "Price the press, or name the action it is part of, or write why it is exempt:\n  "
        + "\n  ".join(unpriced)
    )


def test_every_row_names_a_route_that_exists_and_reaches_ai(graph: Graph) -> None:
    routes = _routes()
    stale = []
    for key in sorted(_named()):
        if key not in routes:
            stale.append(f"{key}: no such route")
        elif graph.path_to_ai(endpoint_node(routes[key])) is None:
            stale.append(f"{key}: no longer reaches AI")
    assert not stale, "AI_PRICES rows the code no longer backs:\n  " + "\n  ".join(stale)


def test_each_route_has_one_row() -> None:
    seen: dict[str, str] = {}
    twice = []
    for action, row in AI_PRICES.items():
        for route in row.routes:
            if route in seen:
                twice.append(f"{route}: {seen[route]} and {action}")
            seen[route] = action
    assert not twice


@pytest.mark.parametrize("action", sorted(AI_PRICES))
def test_each_row_says_one_thing(action: str) -> None:
    row = AI_PRICES[action]
    said = [field for field in ("coins", "job_pass", "owed", "part_of", "exempt") if getattr(row, field) is not None]
    if row.job_pass == "press" and row.coins is not None:
        # A press that also runs off a job: on a job it rides the pass, off one it costs `coins`.
        said.remove("coins")
    assert len(said) == 1, f"{action} sets {said or 'nothing'}; set exactly one"
    assert row.routes
    if row.coins is not None:
        assert row.coins > 0, "a zero price is no price: use owed or exempt"
    if row.owed is not None:
        assert row.owed in CHUNKS_THAT_PRICE
    if row.part_of is not None:
        parent = AI_PRICES.get(row.part_of)
        assert parent is not None and parent.part_of is None and parent.exempt is None, (
            f"{action} is part of {row.part_of}, which must itself be priced or owed"
        )
    if row.exempt is not None:
        assert row.exempt.strip()
    if row.job_pass is not None:
        assert row.job_pass in ("press", "free")


def test_price_reads_a_priced_row() -> None:
    priced = {action: row.coins for action, row in AI_PRICES.items() if row.coins is not None}
    assert priced and all(price(action) == coins for action, coins in priced.items())


@pytest.mark.parametrize("action", ["gap_plan", "weave_interview", "add_job", "cv_weave", "prep_brief"])
def test_price_refuses_a_row_without_coins(action: str) -> None:
    with pytest.raises(ValueError):
        price(action)


# ── the frontend's copy: one place to change a price ──────────────────────


def _frontend_number(key: str) -> int:
    source = (REPO / "frontend/lib/xp-policy.ts").read_text()
    found = re.search(rf"\b{key}:\s*(\d+)", source)
    assert found, f"{key} not found in frontend/lib/xp-policy.ts"
    return int(found.group(1))


def _pack_coins(alias: str) -> int:
    from app.services.billing_catalogue import _BY_ALIAS

    return _BY_ALIAS[alias].coins


def _welcome_coins() -> int:
    """The number the newest migration gives `public.welcome_coins()`."""
    defining = sorted(
        path for path in (REPO / "database/migrations").glob("*.sql")
        if "FUNCTION public.welcome_coins()" in path.read_text()
    )
    assert defining, "no migration defines public.welcome_coins()"
    found = re.search(r"SELECT\s+(\d+)", defining[-1].read_text())
    assert found
    return int(found.group(1))


@pytest.mark.parametrize(("key", "expected"), [
    ("judgeJobCost", lambda: price("judge_jobs")),
    ("jobPassCost", lambda: JOB_PASS_COINS),
    ("cvReplaceMatchCost", lambda: CV_REPLACE_MATCH_COINS),
    ("packCoins", lambda: _pack_coins("apply_pack")),
    ("fullPackCoins", lambda: _pack_coins("filing_intake")),
    ("welcomeBaseline", _welcome_coins),
])
def test_frontend_shows_the_backend_price(key: str, expected) -> None:
    assert _frontend_number(key) == expected(), (
        f"frontend/lib/xp-policy.ts {key} has drifted from the backend; change it to match"
    )


# ── the walk itself: break it on purpose ─────────────────────────────────


def _package(root: Path, files: dict[str, str]) -> Graph:
    for name, source in files.items():
        path = root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(textwrap.dedent(source))
    return Graph(root)


@pytest.fixture
def toy(tmp_path: Path) -> Graph:
    return _package(tmp_path, {
        "app/__init__.py": "",
        "app/services/__init__.py": "",
        "app/services/llm_provider.py": """
            def get_provider():
                return object()
        """,
        "app/services/background/__init__.py": """
            from app.services.background.dispatch import enqueue, handler
        """,
        "app/services/background/dispatch.py": """
            def handler(job_type):
                return lambda fn: fn

            def enqueue(lane, job_type, payload=None):
                return None
        """,
        "app/services/judge.py": """
            from app.services import background
            from app.services.llm_provider import get_provider

            JOB_TYPE = "judge"

            @background.handler(JOB_TYPE)
            async def _judge(payload, allow_retry):
                get_provider()

            @background.handler("tidy")
            async def _tidy(payload, allow_retry):
                return None
        """,
        "app/services/rewrite.py": """
            class Rewriter:
                def run(self):
                    from app.services import llm_provider
                    return llm_provider.get_provider()
        """,
        "app/routers/__init__.py": "",
        "app/routers/toy.py": """
            from app.services import background
            from app.services.rewrite import Rewriter
            from app.services.judge import JOB_TYPE

            def direct():
                from app.services.llm_provider import get_provider
                return get_provider()

            def queued_by_name():
                background.enqueue("fast", "judge", payload={})

            def queued_by_constant():
                background.enqueue("fast", job_type=JOB_TYPE)

            def queued_elsewhere():
                background.enqueue("fast", "tidy")

            def through_a_class():
                return Rewriter().run()

            _TABLE = {"go": direct}

            def through_a_table():
                return _TABLE["go"]()

            def plain():
                return 1
        """,
    })


@pytest.mark.parametrize("name", [
    "direct", "queued_by_name", "queued_by_constant", "through_a_class", "through_a_table",
])
def test_walk_finds_each_way_to_ai(toy: Graph, name: str) -> None:
    path = toy.path_to_ai(("app.routers.toy", name))
    assert path is not None and path[-1] == SINK


@pytest.mark.parametrize("name", ["plain", "queued_elsewhere"])
def test_walk_leaves_routes_without_ai_alone(toy: Graph, name: str) -> None:
    assert toy.path_to_ai(("app.routers.toy", name)) is None


def test_walk_refuses_an_endpoint_it_cannot_find(toy: Graph) -> None:
    with pytest.raises(KeyError):
        toy.path_to_ai(("app.routers.toy", "missing"))
