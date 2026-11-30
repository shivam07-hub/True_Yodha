"""Unload never goes through OpenRouter (Shivam, 2026-11-30).

Whether a listing is gone is the verifier's evidence (ATS API, HTTP status,
closed-marker copy), and Claude runs the drain on this machine. Neither needs a
model, so the entry points must not load the OpenRouter chain, even through a
helper. The import runs in a fresh interpreter so other tests cannot hide it.
"""
from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]

ENTRY_POINTS = (
    "scripts.unload_closed_jobs",
    "scripts.restore_job_archive",
    "app.services.job_unload_archive",
    "app.workers.job_listing_verifier",
    "app.services.job_liveness",
)

MODEL_MODULES = (
    "openai",
    "app.services.llm_provider",
    "app.services.llm_spender",
    "app.services.llm_budget",
    "app.services.llm_ranker",
    "app.services.embeddings",
    "app.services.job_link_reader",
)


def test_unload_and_verifier_load_no_model_client() -> None:
    probe = (
        "import importlib, json, sys\n"
        f"for name in {list(ENTRY_POINTS)!r}:\n"
        "    importlib.import_module(name)\n"
        f"banned = {list(MODEL_MODULES)!r}\n"
        "print(json.dumps(sorted(m for m in sys.modules "
        "if any(m == b or m.startswith(b + '.') for b in banned))))\n"
    )
    result = subprocess.run(
        [sys.executable, "-c", probe],
        cwd=BACKEND,
        capture_output=True,
        text=True,
        timeout=60,
        check=True,
    )
    loaded = json.loads(result.stdout.strip().splitlines()[-1])
    assert loaded == [], f"unload path loads a model client: {loaded}"
