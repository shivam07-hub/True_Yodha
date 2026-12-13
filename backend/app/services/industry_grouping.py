"""Canonical Company Industry Module — ONE vocabulary, ONE interface.

Myro tracks 14 canonical India-market sectors on `companies.industry`
(`CANONICAL_INDUSTRIES`). A `BEFORE INSERT OR UPDATE` trigger on `jobs`
(`private.inherit_company_industry`, migrations `20261213180000` /
`20261213190000`) inherits `companies.industry` whenever a scraped posting
arrives without one and writes that single canonical sector to both
`jobs.industry` and `jobs.industry_group`.

Interface:
- `CANONICAL_INDUSTRIES`: the 14 canonical sectors.
- `canonical_industry(*candidates)`: resolves the first non-empty,
  non-`"unknown"` input into one of the 14 canonical sectors (or `None`).
"""

from __future__ import annotations

from collections.abc import Iterable

CANONICAL_INDUSTRIES: tuple[str, ...] = (
    "BFSI",
    "Fintech",
    "IT Services",
    "Technology",
    "Semiconductors",
    "Consulting & Professional Services",
    "Consumer & Retail",
    "Automotive",
    "Manufacturing & Industrial",
    "Healthcare & Life Sciences",
    "Energy & Resources",
    "Logistics & Supply Chain",
    "Media & Telecom",
    "Diversified",
)


def _norm(value: str | None) -> str:
    return (value or "").strip().lower()


def _contains_any(text: str, keywords: Iterable[str]) -> bool:
    return any(keyword in text for keyword in keywords)


_SECTOR_EXACT: dict[str, str] = {
    "fintech": "Fintech",
    "it services": "IT Services",
    "it consulting": "IT Services",
    "semiconductors": "Semiconductors",
    "automotive": "Automotive",
    "automotive technology": "Automotive",
    "bfsi": "BFSI",
    "banking": "BFSI",
    "financial services": "BFSI",
    "banking / financial services": "BFSI",
    "consulting": "Consulting & Professional Services",
    "consulting & professional services": "Consulting & Professional Services",
    "professional services": "Consulting & Professional Services",
    "healthcare & life sciences": "Healthcare & Life Sciences",
    "healthcare": "Healthcare & Life Sciences",
    "pharmaceutical": "Healthcare & Life Sciences",
    "pharma": "Healthcare & Life Sciences",
    "life sciences": "Healthcare & Life Sciences",
    "consumer health": "Healthcare & Life Sciences",
    "healthcare technology": "Healthcare & Life Sciences",
    "energy & resources": "Energy & Resources",
    "energy": "Energy & Resources",
    "energy & industrial": "Energy & Resources",
    "energy technology": "Energy & Resources",
    "commodities & trading": "Energy & Resources",
    "agri inputs": "Energy & Resources",
    "logistics & supply chain": "Logistics & Supply Chain",
    "shipping & logistics": "Logistics & Supply Chain",
    "shipping / logistics": "Logistics & Supply Chain",
    "logistics technology": "Logistics & Supply Chain",
    "media & telecom": "Media & Telecom",
    "telecommunications": "Media & Telecom",
    "telecom": "Media & Telecom",
    "media & entertainment": "Media & Telecom",
    "media & technology": "Media & Telecom",
    "e-commerce & technology": "Technology",
    "consumer & retail": "Consumer & Retail",
    "consumer goods": "Consumer & Retail",
    "consumer services": "Consumer & Retail",
    "retail": "Consumer & Retail",
    "retail technology": "Consumer & Retail",
    "fmcg": "Consumer & Retail",
    "e-commerce": "Consumer & Retail",
    "hospitality technology": "Consumer & Retail",
    "travel technology": "Consumer & Retail",
    "real estate": "Consumer & Retail",
    "manufacturing & industrial": "Manufacturing & Industrial",
    "manufacturing": "Manufacturing & Industrial",
    "industrial": "Manufacturing & Industrial",
    "engineering": "Manufacturing & Industrial",
    "engineering & industrial": "Manufacturing & Industrial",
    "engineering & infrastructure": "Manufacturing & Industrial",
    "engineering & technology": "Manufacturing & Industrial",
    "industrial & technology": "Manufacturing & Industrial",
    "industrial & agriculture": "Manufacturing & Industrial",
    "industrial distribution": "Manufacturing & Industrial",
    "aerospace & defense": "Manufacturing & Industrial",
    "data center infrastructure": "Manufacturing & Industrial",
    "technology": "Technology",
    "technology / saas": "Technology",
    "ai": "Technology",
    "analytics": "Technology",
    "cybersecurity": "Technology",
    "developer tools": "Technology",
    "hr technology": "Technology",
    "customer experience": "Technology",
    "diversified": "Diversified",
    "conglomerates": "Diversified",
}

_SECTOR_RULES: tuple[tuple[str, tuple[str, ...]], ...] = (
    ("Fintech", ("fintech",)),
    ("IT Services", ("it service", "it consulting")),
    ("Semiconductors", ("semiconductor",)),
    ("Automotive", ("automotive",)),
    ("BFSI", ("bank", "financial", "insurance", "payments", "wealth", "asset management", "capital market", "trading")),
    ("Consulting & Professional Services", ("consulting", "advisory", "professional service", "strategy")),
    ("Healthcare & Life Sciences", ("health", "pharma", "biotech", "life science", "medical")),
    ("Energy & Resources", ("energy", "oil", "gas", "utility", "renewable", "mining")),
    ("Logistics & Supply Chain", ("logistics", "supply chain", "shipping", "freight", "transport", "railway", "air cargo")),
    ("Media & Telecom", ("telecom", "media", "entertainment", "advertising")),
    ("Consumer & Retail", ("consumer", "retail", "fmcg", "fashion", "luxury", "e-commerce", "hospitality", "travel")),
    ("Manufacturing & Industrial", ("manufactur", "industrial", "engineering", "aerospace", "defense", "infrastructure", "chemical", "electrical", "machinery")),
    ("Technology", ("tech", "software", "saas", "cyber", "cloud", "developer")),
)


def _resolve_one(raw: str | None) -> str | None:
    value = _norm(raw)
    if not value or value == "unknown":
        return None
    if value in _SECTOR_EXACT:
        return _SECTOR_EXACT[value]
    for sector, keywords in _SECTOR_RULES:
        if _contains_any(value, keywords):
            return sector
    return "Diversified"


def canonical_industry(*candidates: str | None) -> str | None:
    """Resolve the first non-empty, non-unknown candidate into one of the 14 canonical sectors.

    Mirrors SQL `public.canonical_industry(text)`.
    """
    for raw in candidates:
        resolved = _resolve_one(raw)
        if resolved is not None:
            return resolved
    return None
