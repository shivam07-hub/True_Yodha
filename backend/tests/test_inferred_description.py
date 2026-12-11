"""What a company wants for a role it posted with only a title (#74).

The tailoring steps read the job's description. A title-only job's is written
once from the role's described postings and shared (`inferred_description`).
"""
from __future__ import annotations

import asyncio
from pathlib import Path
from typing import Any

from app.services import inferred_description as inferred
from app.services.listing_description import MIN_LISTING_JD_CHARS
from app.services.llm_provider import LLMProviderError

STUB = "No JD provided on the company page. Matching and skill extraction are limited for this listing."
POSTED = "Own the branch book: acquire, deepen and retain deposit relationships. " * 6
WRITTEN = (
    "What the role does\n- Acquire and grow savings and current account relationships\n"
    "- Cross-sell loans and investments\nMust have\n- 2+ years in branch banking sales\n"
    "- Knowledge of KYC and branch operations\nGood to have\n- An existing client base in the city\n"
) * 2


class _Repo:
    def __init__(self, *, stored: dict[str, Any] | None = None, matches: list[dict[str, Any]] | None = None) -> None:
        self.stored = stored
        self.matches = matches or []
        self.saved: list[tuple[str, str, list[str], int]] = []

    def get_inferred_description(self, _job_id: str) -> dict[str, Any] | None:
        return self.stored

    def described_postings_like(self, _job_id: str, _limit: int) -> list[dict[str, Any]]:
        return self.matches

    def get_jobs_by_ids(self, ids: list[str]) -> list[dict[str, Any]]:
        return [{"job_id": i, "job_title": "Relationship Manager", "company_name": "Kotak" if i == "k2" else "Axis Bank",
                 "job_description": POSTED} for i in ids]

    def save_inferred_description(self, job_id: str, text: str, sources: list[str], same: int) -> None:
        self.saved.append((job_id, text, sources, same))


class _Provider:
    def __init__(self, answer: str | Exception) -> None:
        self.answer = answer
        self.messages: list[list[dict[str, str]]] = []

    async def complete(self, messages: list[dict[str, str]], **_kw: Any) -> str:
        self.messages.append(messages)
        if isinstance(self.answer, Exception):
            raise self.answer
        return self.answer


_JOB = {"job_id": "k1", "job_title": "Relationship Manager_Vishwas-Sales_Chennai",
        "company_name": "Kotak", "job_description": STUB, "location": "Chennai, India"}


def test_a_posted_description_is_the_working_text() -> None:
    words = asyncio.run(inferred.working_description(_Repo(), {**_JOB, "job_description": POSTED}, _Provider("")))
    assert words == inferred.WorkingDescription(text=POSTED)


def test_a_stored_inferred_description_costs_no_model_call() -> None:
    provider = _Provider("unused")
    repo = _Repo(stored={"description": WRITTEN, "source_job_ids": ["k2", "a1"], "same_company": 1})
    words = asyncio.run(inferred.working_description(repo, _JOB, provider))
    assert (words.inferred, words.sources, words.same_company) == (True, 2, 1)
    assert provider.messages == []


def test_a_title_only_job_is_read_from_its_role_s_described_postings_and_stored() -> None:
    repo = _Repo(matches=[{"job_id": "k2", "same_company": True}, {"job_id": "a1", "same_company": False}])
    provider = _Provider(WRITTEN)
    words = asyncio.run(inferred.working_description(repo, _JOB, provider))
    assert words.inferred and words.text == WRITTEN.strip()
    assert (words.sources, words.same_company) == (2, 1)
    assert repo.saved == [("k1", WRITTEN.strip(), ["k2", "a1"], 1)]
    prompt = provider.messages[0][1]["content"]
    assert "2 postings of this role" in prompt and "(1 at Kotak, 1 at other employers)" in prompt
    assert "follow Kotak's" in prompt


def test_a_role_with_no_described_posting_is_read_off_its_title_and_says_so() -> None:
    provider = _Provider(WRITTEN)
    words = asyncio.run(inferred.working_description(_Repo(), _JOB, provider))
    assert words.inferred and words.sources == 0
    assert "No posting of this role carries a description" in provider.messages[0][1]["content"]


def test_a_failed_read_stores_nothing_and_leaves_nothing_to_tailor_against() -> None:
    repo = _Repo(matches=[{"job_id": "k2", "same_company": True}])
    for answer in (LLMProviderError("down"), "no headings at all " * 30, "What the role does\nMust have\n- short"):
        words = asyncio.run(inferred.working_description(repo, _JOB, _Provider(answer)))
        assert words == inferred.WorkingDescription(text="")
    assert repo.saved == []


def test_the_written_text_is_a_description_by_the_one_rule() -> None:
    assert inferred.parse(WRITTEN) is not None
    assert len(inferred.parse(WRITTEN) or "") >= MIN_LISTING_JD_CHARS


def test_the_sql_reads_the_role_part_of_the_title_and_the_company_first() -> None:
    sql = (Path(__file__).parents[2] / "database/migrations/20261211150000_title_only_jobs_read_their_roles_postings.sql").read_text().lower()
    assert "create or replace function public.role_head(" in sql
    assert "create or replace function public.described_postings_like(" in sql
    assert "order by one.same_company desc" in sql
    assert "s.live and s.has_jd" in sql
    assert "create table if not exists public.job_inferred_descriptions" in sql
    assert "references public.jobs(job_id) on delete cascade" in sql
    # When the company's own text lands, what was written for it goes.
    assert "delete from public.job_inferred_descriptions where job_id = new.job_id" in sql


def test_a_short_posting_is_kept_as_the_company_s_own_words() -> None:
    provider = _Provider(WRITTEN)
    job = {**_JOB, "job_description": "Equity research, corporate finance, credit analysis."}
    asyncio.run(inferred.working_description(_Repo(), job, provider))
    assert "What the posting itself says (short): Equity research" in provider.messages[0][1]["content"]
    provider = _Provider(WRITTEN)
    asyncio.run(inferred.working_description(_Repo(), _JOB, provider))
    assert "What the posting itself says" not in provider.messages[0][1]["content"]
