"""Interface tests for the Canonical Company Industry Module (Option A — 14 sectors)."""

from __future__ import annotations

import pytest

from app.services import skill_gate
from app.services.industry_grouping import (
    CANONICAL_INDUSTRIES,
    CANONICAL_INDUSTRY_GROUPS,
    canonical_industry,
    industry_group_for,
    normalize_industry_group,
)

NOTICE_CAUSE_KEY = "disagreement:industry"


def test_prefers_explicit_industry_group_when_present() -> None:
    assert normalize_industry_group("Technology", "BFSI") == "Technology"


def test_derives_group_from_raw_industry_when_group_missing() -> None:
    assert normalize_industry_group(None, "IT Services & Consulting") == "Technology"
    assert normalize_industry_group(None, "Banking / Financial Services") == "BFSI"
    assert normalize_industry_group(None, "Pharmaceutical / Life Sciences") == "Healthcare & Life Sciences"


def test_defaults_to_diversified_for_unknown_industry_text() -> None:
    assert normalize_industry_group(None, "Something Totally New") == "Diversified"


def test_returns_none_when_both_values_missing() -> None:
    assert normalize_industry_group(None, None) is None
    assert canonical_industry(None) is None
    assert canonical_industry("unknown") is None
    assert canonical_industry("  ") is None


@pytest.mark.parametrize(
    ("raw", "expected_sector", "expected_group"),
    [
        ("IT Services", "IT Services", "Technology"),
        ("Semiconductors", "Semiconductors", "Technology"),
        ("Fintech", "Fintech", "BFSI"),
        ("Automotive", "Automotive", "Manufacturing & Industrial"),
        ("Engineering & Industrial", "Manufacturing & Industrial", "Manufacturing & Industrial"),
        ("Engineering & Infrastructure", "Manufacturing & Industrial", "Manufacturing & Industrial"),
        ("Energy & Industrial", "Energy & Resources", "Energy & Resources"),
        ("E-commerce", "Consumer & Retail", "Consumer & Retail"),
        ("E-commerce & Technology", "Technology", "Technology"),
        ("Consulting", "Consulting & Professional Services", "Consulting & Professional Services"),
        ("Pharmaceutical", "Healthcare & Life Sciences", "Healthcare & Life Sciences"),
        ("Consumer Health", "Healthcare & Life Sciences", "Healthcare & Life Sciences"),
        ("Cybersecurity", "Technology", "Technology"),
        ("Shipping & Logistics", "Logistics & Supply Chain", "Logistics & Supply Chain"),
        ("Telecommunications", "Media & Telecom", "Media & Telecom"),
    ],
)
def test_canonical_industry_maps_messy_strings_into_14_sectors_and_10_groups(
    raw: str, expected_sector: str, expected_group: str
) -> None:
    assert canonical_industry(raw) == expected_sector
    assert expected_sector in CANONICAL_INDUSTRIES
    assert industry_group_for(expected_sector) == expected_group
    assert expected_group in CANONICAL_INDUSTRY_GROUPS


def test_every_canonical_sector_resolves_in_skill_gate_without_missing_domains() -> None:
    assert len(CANONICAL_INDUSTRIES) == 14
    for sector in CANONICAL_INDUSTRIES:
        assert canonical_industry(sector) == sector
        assert industry_group_for(sector) in CANONICAL_INDUSTRY_GROUPS
        allowed = skill_gate._allowed_l1(sector, None)
        assert allowed is not None and len(allowed) > 0, f"skill_gate missing domains for {sector}"
