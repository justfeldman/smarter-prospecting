"""Analysis by fixed rules. Statements are quoted from the source, never written."""

import re

from smarter_research.names import GENERIC_NAME_WORDS, core_name, names_company
from smarter_research.schema import Evidence, EvidenceKind, Subject

from smarter_ai.schema import Category, Confidence, Finding

# Checked in order: the first match decides the category.
PATTERNS: list[tuple[Category, re.Pattern[str]]] = [
    (category, re.compile(pattern, re.I))
    for category, pattern in [
        (
            Category.RISK,
            r"\b(layoffs?|lay(s|ing)? off|bankruptcy|insolvency|receivership|restructuring|"
            r"chapter 11|lawsuit|sued|recalls?|data breach|closures?|"
            r"to close .{0,30}(plant|factory|store|office|facility|branch))\b",
        ),
        (
            Category.OWNERSHIP,
            r"\b((majority|minority|controlling|equity) (stake|interest|investment)|"
            r"private equity|new owners?|change of ownership|succession|management buyout|"
            r"(is|was|been|to be) acquired by|acquired by|sold to|joins forces|"
            r"combines? operations)\b",
        ),
        (
            Category.ACQUISITION,
            r"\b(acquires?|acquired|acquiring|acquisitions?|merges?|mergers?|takeover|buys|"
            r"divests?|divestitures?|buyout)\b",
        ),
        (
            Category.FINANCING,
            r"\b(credit facility|term loan|refinanc\w+|senior notes|funding round|"
            r"series [a-f]\b|raises? \$|bond offering|private placement)",
        ),
        (
            Category.LEADERSHIP,
            r"\b(appoints?|appointed|names? .{0,40}(chief|president|ceo|cfo|coo)|"
            r"(new|promot\w+) .{0,40}(chief \w+ officer|ceo|cfo|coo|president)|steps? down)\b",
        ),
        (
            Category.EXPANSION,
            r"\b(expands?|expanding|expansion|to invest|"
            r"new (\w+ ){0,2}(facility|plant|warehouse|office|headquarters|factory|location|store|"
            r"hub)|breaks? ground|opens? (a |its )?new)\b",
        ),
        (
            Category.CONTRACT,
            r"\b(wins? .{0,40}(contract|agreement|order)|awarded|supply agreement|"
            r"partners? with|partnership|joint venture)\b",
        ),
        (
            Category.RESULTS,
            r"\b((first|second|third|fourth)[- ]quarter|full[- ]year|annual) .{0,20}"
            r"(results|earnings|revenue|sales)\b",
        ),
    ]
]

FILING_ITEMS = {
    "8-K:1.01": Category.CONTRACT,
    "8-K:1.02": Category.CONTRACT,
    "8-K:1.03": Category.RISK,
    "8-K:2.01": Category.ACQUISITION,
    "8-K:2.02": Category.RESULTS,
    "8-K:2.03": Category.FINANCING,
    "8-K:2.04": Category.RISK,
    "8-K:2.05": Category.RISK,
    "8-K:2.06": Category.RISK,
    "8-K:3.01": Category.RISK,
    "8-K:5.01": Category.ACQUISITION,
    "8-K:5.02": Category.LEADERSHIP,
}

# Share-price commentary and trades by funds. These use the same words as real deals.
NOISE = re.compile(
    r"\b(shares (of|in|sold|bought|acquired)|\d[\d,]* shares|stock (position|price)|price target|"
    r"holdings in|dividend|analysts?|zacks|buy or sell|market (size|report|forecast))\b",
    re.I,
)

SAME_STORY_OVERLAP = 0.6
SAME_STORY_DAYS = 14


def classify(text: str) -> Category | None:
    # A headline that asks a question reports nothing.
    if NOISE.search(text) or text.rstrip().endswith("?"):
        return None
    return next((category for category, pattern in PATTERNS if pattern.search(text)), None)


class RuleBasedAnalyzer:
    name = "rules-v1"

    def analyze(self, subject: Subject, evidence: list[Evidence]) -> list[Finding]:
        findings: list[Finding] = []
        stories: list[tuple[Category, list[Evidence]]] = []
        for item in evidence:
            if item.kind is EvidenceKind.FILING:
                findings += self._filing(item)
            elif _is_about(item, item.title, subject) and (category := classify(item.title)):
                same = next(
                    (s for c, s in stories if c is category and _same_story(s[0], item, subject)),
                    None,
                )
                if same is None:
                    stories.append((category, [item]))
                else:
                    same.append(item)
            elif quoted := _quote(item, subject):
                category, sentence = quoted
                findings.append(_finding(category, sentence, [item]))
        findings += [_finding(category, items[0].title, items) for category, items in stories]
        findings = [_check_identity(f, subject, evidence) for f in findings]
        if profile := _profile(evidence):
            findings.append(profile)
        return findings

    @staticmethod
    def _filing(item: Evidence) -> list[Finding]:
        category = next((FILING_ITEMS[c] for c in item.source_codes if c in FILING_ITEMS), None)
        if category is None:
            return []
        return [
            Finding(
                category=category,
                statement=item.title,
                published_on=item.published_on,
                confidence=Confidence.HIGH,
                confidence_reason="Official regulatory filing",
                evidence_urls=[item.url],
            )
        ]


def _is_about(item: Evidence, text: str, subject: Subject) -> bool:
    """A company's own pages are about it. In other people's, the words must name it."""
    published_by_others = item.kind in (EvidenceKind.NEWS, EvidenceKind.WEB)
    return not published_by_others or names_company(text, subject.name)


def _quote(item: Evidence, subject: Subject) -> tuple[Category, str] | None:
    """The first sentence in the source that matches a rule."""
    for sentence in re.split(r"(?<=[.!?])\s+|\n", item.excerpt):
        if (
            30 <= len(sentence) <= 300
            and _is_about(item, sentence, subject)
            and (category := classify(sentence))
        ):
            return category, sentence
    return None


def _same_story(a: Evidence, b: Evidence, subject: Subject) -> bool:
    if a.published_on and b.published_on:
        if abs((a.published_on - b.published_on).days) > SAME_STORY_DAYS:
            return False
    # The company's own name is in every headline, so it says nothing about the story.
    ignored = set(core_name(subject.name).split())
    words_a = set(core_name(a.title).split()) - ignored
    words_b = set(core_name(b.title).split()) - ignored
    union = words_a | words_b
    return bool(union) and len(words_a & words_b) / len(union) >= SAME_STORY_OVERLAP


def _finding(category: Category, statement: str, items: list[Evidence]) -> Finding:
    confidence, reason = _confidence(items)
    return Finding(
        category=category,
        statement=statement,
        published_on=min((i.published_on for i in items if i.published_on), default=None),
        confidence=confidence,
        confidence_reason=reason,
        evidence_urls=[i.url for i in items],
    )


def _check_identity(finding: Finding, subject: Subject, evidence: list[Evidence]) -> Finding:
    """Lower the confidence when the source may be about another company of a similar name."""
    distinctive = set(core_name(subject.name).split()) - GENERIC_NAME_WORDS
    cited = [item for item in evidence if item.url in finding.evidence_urls]
    if len(distinctive) >= 2 or any(
        item.kind in (EvidenceKind.COMPANY_WEBSITE, EvidenceKind.FILING) for item in cited
    ):
        return finding
    text = " ".join(f"{item.title} {item.excerpt}" for item in cited).lower()
    places = [p.strip().lower() for p in (subject.location or "").split(",")]
    if any(len(place) > 3 and place.isalpha() and place in text for place in places):
        return finding
    return finding.model_copy(
        update={
            "confidence": Confidence.LOW,
            "confidence_reason": "May be about another company with a similar name",
        }
    )


def _confidence(items: list[Evidence]) -> tuple[Confidence, str]:
    dated = any(i.published_on or i.seen_on for i in items)
    publishers = {i.publisher for i in items}
    if not dated:
        return Confidence.LOW, "The source does not state a date"
    if any(i.kind is EvidenceKind.COMPANY_WEBSITE for i in items):
        return Confidence.HIGH, "Announced by the company"
    # The same headline on several sites is one article, republished.
    if len(publishers) > 1 and len({i.title.lower() for i in items}) > 1:
        return Confidence.HIGH, f"Reported by {len(publishers)} separate publishers"
    return Confidence.MEDIUM, "Reported by one publisher"


def _profile(evidence: list[Evidence]) -> Finding | None:
    """What the company says it does, from the first page read on its website."""
    home = next((i for i in evidence if i.kind is EvidenceKind.COMPANY_WEBSITE), None)
    if home is None or home.published_on:
        return None
    return Finding(
        category=Category.PROFILE,
        statement=home.excerpt.split("\n")[0][:400],
        published_on=None,
        confidence=Confidence.MEDIUM,
        confidence_reason="The company's own description",
        evidence_urls=[home.url],
    )
