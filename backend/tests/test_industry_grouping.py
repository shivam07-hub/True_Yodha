"""Interface tests for the single Canonical Company Industry Module (14 sectors)."""

from __future__ import annotations

import pytest

from app.services import skill_gate
from app.services.industry_grouping import CANONICAL_INDUSTRIES, canonical_industry

NOTICE_CAUSE_KEY = "disagreement:industry"


def test_resolves_first_non_empty_candidate_in_order() -> None:
    assert canonical_industry("Technology", "BFSI") == "Technology"
    assert canonical_industry(None, "unknown", "Banking / Financial Services") == "BFSI"
    assert canonical_industry(None, "Pharmaceutical / Life Sciences") == "Healthcare & Life Sciences"


def test_defaults_to_diversified_for_unrecognised_text_and_none_for_missing() -> None:
    assert canonical_industry("Something Totally New") == "Diversified"
    assert canonical_industry(None) is None
    assert canonical_industry("unknown") is None
    assert canonical_industry("  ", None) is None


@pytest.mark.parametrize(
    ("raw", "expected_sector"),
    [
        ("IT Services", "IT Services"),
        ("IT Services & Consulting", "IT Services"),
        ("Semiconductors", "Semiconductors"),
        ("Fintech", "Fintech"),
        ("Automotive", "Automotive"),
        ("Engineering & Industrial", "Manufacturing & Industrial"),
        ("Engineering & Infrastructure", "Manufacturing & Industrial"),
        ("Energy & Industrial", "Energy & Resources"),
        ("E-commerce", "Consumer & Retail"),
        ("E-commerce & Technology", "Technology"),
        ("Consulting", "Consulting & Professional Services"),
        ("Pharmaceutical", "Healthcare & Life Sciences"),
        ("Consumer Health", "Healthcare & Life Sciences"),
        ("Cybersecurity", "Technology"),
        ("Shipping & Logistics", "Logistics & Supply Chain"),
        ("Telecommunications", "Media & Telecom"),
    ],
)
def test_canonical_industry_maps_messy_strings_into_14_sectors(
    raw: str, expected_sector: str
) -> None:
    assert canonical_industry(raw) == expected_sector
    assert expected_sector in CANONICAL_INDUSTRIES


def test_every_canonical_sector_resolves_in_skill_gate_without_missing_domains() -> None:
    assert len(CANONICAL_INDUSTRIES) == 14
    for sector in CANONICAL_INDUSTRIES:
        assert canonical_industry(sector) == sector
        allowed = skill_gate._allowed_l1(sector, None)
        assert allowed is not None and len(allowed) > 0, f"skill_gate missing domains for {sector}"
