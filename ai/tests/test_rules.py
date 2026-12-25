from datetime import date

import pytest
from smarter_ai.rules import RuleBasedAnalyzer, classify
from smarter_ai.schema import Category, Confidence, reject_unsupported
from smarter_research.schema import Evidence, EvidenceKind, Subject

SUBJECT = Subject(slug="acme", name="Acme Widgets")


def evidence(
    title: str,
    n: int = 1,
    kind: EvidenceKind = EvidenceKind.NEWS,
    published_on: date | None = date(2026, 5, 4),
    excerpt: str = "Short.",
    codes: list[str] | None = None,
) -> Evidence:
    return Evidence(
        kind=kind,
        url=f"https://news{n}.example/story",
        title=title,
        publisher=f"news{n}.example",
        published_on=published_on,
        excerpt=excerpt,
        source_codes=codes or [],
    )


@pytest.mark.parametrize(
    ("text", "category"),
    [
        ("Acme acquires Bolt", Category.ACQUISITION),
        ("Acme breaks ground on Ohio plant", Category.EXPANSION),
        ("Acme names Kim Lee chief financial officer", Category.LEADERSHIP),
        ("Acme closes $50M credit facility", Category.FINANCING),
        ("Acme wins state highway contract", Category.CONTRACT),
        ("Acme reports third-quarter results", Category.RESULTS),
        ("Acme announces layoffs", Category.RISK),
        ("Zenith buys majority stake in Acme", Category.OWNERSHIP),
        ("Acme combines operations with Bolt", Category.OWNERSHIP),
        ("Acme acquired by Zenith", Category.OWNERSHIP),
        ("Fund acquires 1,200 shares of Acme", None),
        ("Five ways to choose a widget", None),
    ],
)
def test_classify(text: str, category: Category | None) -> None:
    assert classify(text) is category


def test_the_same_story_is_merged_and_corroborated() -> None:
    (finding,) = RuleBasedAnalyzer().analyze(
        SUBJECT,
        [
            evidence("Acme Widgets acquires Bolt Fasteners", 1),
            evidence("Acme Widgets acquires Bolt Fasteners Co", 2, published_on=date(2026, 5, 5)),
        ],
    )
    assert len(finding.evidence_urls) == 2
    assert finding.confidence is Confidence.HIGH
    assert finding.published_on == date(2026, 5, 4)


def test_different_or_distant_stories_stay_separate() -> None:
    findings = RuleBasedAnalyzer().analyze(
        SUBJECT,
        [
            evidence("Acme Widgets acquires Bolt Fasteners", 1),
            evidence("Acme Widgets acquires Zenith Tools", 2),
            evidence("Acme Widgets acquires Bolt Fasteners", 3, published_on=date(2025, 1, 1)),
        ],
    )
    assert len(findings) == 3


def test_undated_sources_are_low_confidence_and_quoted_exactly() -> None:
    sentence = "Acme Widgets is expanding its second shift in Ohio."
    (finding,) = RuleBasedAnalyzer().analyze(
        SUBJECT, [evidence("Jobs", published_on=None, excerpt=f"Join us today. {sentence}")]
    )
    assert finding.statement == sentence
    assert finding.confidence is Confidence.LOW
    assert finding.published_on is None


def test_filings_use_official_item_codes() -> None:
    (finding,) = RuleBasedAnalyzer().analyze(
        SUBJECT, [evidence("Form 8-K: X", kind=EvidenceKind.FILING, codes=["8-K:5.02"])]
    )
    assert (finding.category, finding.confidence) == (Category.LEADERSHIP, Confidence.HIGH)


def test_no_evidence_gives_no_findings() -> None:
    analyzer = RuleBasedAnalyzer()
    assert analyzer.analyze(SUBJECT, []) == []
    assert analyzer.analyze(SUBJECT, [evidence("Five ways to choose a widget")]) == []


def test_findings_citing_unknown_sources_are_rejected() -> None:
    source = evidence("Acme Widgets acquires Bolt")
    (finding,) = RuleBasedAnalyzer().analyze(SUBJECT, [source])
    invented = finding.model_copy(update={"evidence_urls": ["https://made-up.example"]})
    assert reject_unsupported([finding, invented], [source]) == [finding]


def test_a_common_name_needs_something_to_confirm_it() -> None:
    subject = Subject(slug="apex", name="Apex Insurance", location="Mississauga, L5B 1N1")
    title = "Apex Insurance acquires Bolt"
    (unsure,) = RuleBasedAnalyzer().analyze(subject, [evidence(title)])
    assert unsure.confidence is Confidence.LOW
    assert "another company" in unsure.confidence_reason
    (confirmed,) = RuleBasedAnalyzer().analyze(
        subject, [evidence(title, excerpt="The Mississauga brokerage has grown.")]
    )
    assert confirmed.confidence is Confidence.MEDIUM


def test_a_republished_article_is_not_corroboration() -> None:
    title = "Acme Bolt Widgets acquires Zenith"
    subject = Subject(slug="acme", name="Acme Bolt Widgets")
    (finding,) = RuleBasedAnalyzer().analyze(subject, [evidence(title, 1), evidence(title, 2)])
    assert finding.confidence is Confidence.MEDIUM


def test_news_about_someone_else_is_not_a_finding() -> None:
    subject = Subject(slug="x", name="Tamarind Ridge Foods")
    other = Evidence(
        kind=EvidenceKind.NEWS,
        url="https://news.example/1",
        title="Osprey acquires Birch Capital",
        publisher="News",
        published_on=date(2026, 5, 4),
        excerpt="Osprey acquired Birch in May. Tamarind Ridge Foods sponsored the event in Peel.",
    )
    assert RuleBasedAnalyzer().analyze(subject, [other]) == []
    named = other.model_copy(
        update={"excerpt": "Birch grew. Tamarind Ridge Foods acquired a bakery in Peel last week."}
    )
    [finding] = RuleBasedAnalyzer().analyze(subject, [named])
    assert finding.statement == "Tamarind Ridge Foods acquired a bakery in Peel last week."


def test_a_question_reports_nothing() -> None:
    assert classify("Can acquisitions carry the growth story?") is None
