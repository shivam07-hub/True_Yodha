"""cv_claims — the CV claims only their owner can settle, asked once (2026-12-18)."""
import pytest

from app.services import cv_claims

CV = {
    "experience": [
        {"role": "GTM Business Development Manager", "company": "Capgemini GCC Growth", "bullets": [
            "Owned the India GTM plan for South Central Europe GCC clients, driving €500K+ revenue targets.",
            "Expanded Data & AI capacity by adding ~200 resources and securing $2M+ multi-year proposals.",
            "Moved to the UK GTM team in May 2026 and pitched cloud on RFPs at 10× the India scale.",
        ]},
        {"role": "Sales Enablement", "company": "Capgemini GCC Growth", "bullets": [
            "Co-designed Agentic AI bots for sales enablement with campaign measurement.",
        ]},
        {"role": "Data Engineer", "company": "JLL Technology", "bullets": [
            "SPOC for 50+ enterprise clients (US & EMEA) on data and analytics.",
        ]},
    ],
}


def _asked(cv, answered=None):
    return [(q.kind, q.subject) for q in cv_claims.detect(cv, answered)]


def test_the_four_claims_a_reader_cannot_settle_are_asked():
    assert _asked(CV) == [
        ("target", "€500K+"), ("deal", "$2M+"), ("move", "UK GTM team"), ("built", "Agentic AI bots"),
    ]


def test_each_question_offers_only_answers_a_person_can_give():
    deal = next(q for q in cv_claims.detect(CV) if q.kind == "deal")
    assert deal.question == "What happened to $2M+?"
    assert [o["label"] for o in deal.options] == [
        "Signed — I drove it", "Signed — I was on the team", "Won, not signed yet", "Still a proposal",
    ]


def test_the_figure_asked_about_is_the_one_the_deal_word_sits_by():
    cv = {"experience": [{"company": "C", "bullets": [
        "Shaped a $2M Azure feature into a $20M book of RFP and RFI responses."]}]}
    assert _asked(cv) == [("deal", "$20M")]


def test_an_answered_claim_is_never_asked_again_even_reworded():
    q = next(q for q in cv_claims.detect(CV) if q.kind == "deal")
    claims = cv_claims.record({}, q, "signed_drove")
    reworded = {"experience": [{"company": "Capgemini GCC Growth", "bullets": [
        "Negotiated $2M+ in multi-year proposals for an Energy MNC."]}]}
    assert _asked(reworded, claims) == []


def test_the_same_figure_at_another_employer_is_its_own_claim():
    q = next(q for q in cv_claims.detect(CV) if q.kind == "deal")
    claims = cv_claims.record({}, q, "proposal")
    elsewhere = {"experience": [{"company": "JLL Technology", "bullets": ["Secured $2M+ in renewals."]}]}
    assert _asked(elsewhere, claims) == [("deal", "$2M+")]


def test_an_answer_the_question_never_offered_is_refused():
    q = next(q for q in cv_claims.detect(CV) if q.kind == "move")
    with pytest.raises(ValueError):
        cv_claims.record({}, q, "signed_drove")


def test_the_interview_asks_at_most_four():
    cv = {"experience": [{"company": "C", "bullets": [
        f"Secured ${n}M proposals for client {n}." for n in range(1, 9)]}]}
    assert len(cv_claims.detect(cv)) == cv_claims.MAX_QUESTIONS


def test_find_reads_the_claim_off_the_cv_and_nothing_else():
    q = cv_claims.detect(CV)[0]
    assert cv_claims.find(CV, q.key).subject == q.subject
    assert cv_claims.find(CV, "not-a-key") is None


def _settled():
    claims: dict = {}
    for q in cv_claims.detect(CV):
        claims = cv_claims.record(claims, q, {
            "target": "own", "deal": "signed_drove", "move": "selected", "built": "team",
        }[q.kind])
    return claims


def test_the_weave_reads_each_answer_as_the_verb_it_allows():
    digest = cv_claims.digest(_settled())
    assert "$2M+ was signed and they drove it" in digest
    assert "€500K+ was their own personal target" in digest
    assert "selected for the UK GTM team" in digest
    assert 'write "co-built" or "co-designed"' in digest
    assert "(Capgemini GCC Growth)" in digest


def test_an_upgrade_word_needs_a_confirmed_fact():
    source = "Expanded capacity by securing $2M+ multi-year proposals."
    rewrite = "Negotiated and signed $2M+ in multi-year contracts."
    assert cv_claims.upgrades(source, rewrite) == ["signed", "contract"]
    allowed = cv_claims.allowed_words(_settled(), "Capgemini GCC Growth")
    assert cv_claims.upgrades(source, rewrite, allowed) == []


def test_a_fact_allows_its_words_only_at_its_own_employer():
    assert cv_claims.allowed_words(_settled(), "JLL Technology") == ""
    assert "selected" in cv_claims.allowed_words(_settled())


def test_a_word_the_source_already_states_is_no_upgrade():
    assert cv_claims.upgrades("Won a €100K product with Alstom.", "Won a €100K deal with Alstom India.") == []


def test_a_move_does_not_become_a_selection_unasked():
    assert cv_claims.upgrades(
        "Moved to the UK GTM team in May 2026.", "Selected for the UK GTM team in May 2026.",
    ) == ["selected"]


def test_a_strategy_for_someone_elses_platforms_is_not_a_build():
    cv = {"experience": [{"company": "Accenture", "bullets": [
        "Developed the GTM strategy for EV charging and MaaS platforms for a South Korean client.",
        "Developed consulting-grade Capability Maturity Frameworks to benchmark platforms.",
    ]}]}
    assert _asked(cv) == [("built", "consulting-grade Capability Maturity Frameworks")]
