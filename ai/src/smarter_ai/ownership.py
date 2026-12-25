"""Who owns a company, as far as the evidence states it.

Fixed rules over sentences the sources published. Three outcomes, and one principle: a missing
parent is never evidence of independence. Only a statement about ownership is. When sources
disagree, or may be about another company, the answer is unknown and the clue is kept for a person.
"""

import re
from collections.abc import Iterator, Sequence
from enum import StrEnum

import httpx
from pydantic import BaseModel, Field
from smarter_research.names import core_name, mentions
from smarter_research.schema import CorporateRecord, Evidence, EvidenceKind, Subject

from smarter_ai.rules import GENERIC_NAME_WORDS
from smarter_ai.schema import Confidence


class Ownership(StrEnum):
    INDEPENDENT = "independent"
    PART_OF_GROUP = "part_of_group"
    UNKNOWN = "unknown"


class Citation(BaseModel):
    url: str
    quote: str


class OwnershipConclusion(BaseModel):
    ownership: Ownership
    parent_name: str | None = None
    # None when nothing is concluded.
    confidence: Confidence | None = None
    reason: str
    # For unknown, clues worth a look. They do not support a conclusion.
    citations: list[Citation] = Field(default_factory=list)


class Statement(BaseModel):
    """What one sentence says. A clue when `ownership` is unknown."""

    ownership: Ownership
    reason: str
    citation: Citation
    confidence: Confidence | None = None
    parent_name: str | None = None


ANALYZER = "ownership-rules-v1"
MAX_CITATIONS = 3
MAX_QUOTE = 400

# A capitalised name, up to eight words, allowing "of", "and" and "&" inside it.
ORG = (
    r"(?:[Tt]he\s+)?(?P<org>[A-Z0-9][\w&.'’/\-]*"
    r"(?:\s+(?:(?:of|and|de)\s+)?(?:&\s*)?[A-Z0-9][\w&.'’/\-]*){0,7})"
)
ORG_TAIL = re.compile(r"\s+(?:In|For|To|On|As|From|With|Since|By|At|Is|Was)\b.*$")
# Names of memberships, not of owners.
ASSOCIATION = re.compile(
    r"\b(association|council|chamber|institute|society|board|bureau|federation|alliance|network|"
    r"club|foundation|government|ministry|university|college|registry)\b",
    re.I,
)
# "Owned by" can name a person. These words show that it names an organisation.
ORGANISATION = re.compile(
    r"\b(inc|incorporated|ltd|limited|corp|corporation|llc|lp|llp|plc|group|holdings?|capital|"
    r"partners|insurance|company|companies|financial|services|realty|properties|technologies|"
    r"systems|solutions|international|enterprises|investments|equity|bank|reit)\b",
    re.I,
)
HISTORY = re.compile(
    r"\b(formerly|previously|once|no longer|not|never|until|former|used to|originally|divest\w*|"
    r"spun|buy-?out|bought back|competitors?|unlike)\b",
    re.I,
)
PENDING = re.compile(
    r"\b(to (?:be )?(?:acquired?|buy|bought|purchased?)|agree[ds]?|agreement|plans?|proposed|"
    r"intends?|would|may|could|talks|rumou?r\w*|will|bid|offers?)\b",
    re.I,
)
PAST = re.compile(r"\b(was|were|began|started|had|founded as)\b", re.I)

SUFFIX = r"(?:[ ,]*\b(?:inc|ltd|limited|corp|corporation|llc|co|llp|lp|brokerage|group)\b\.?)*"
# "Acme Ltd. (Acme), a Toronto broker, is now a ..."
ASIDE = r"(?:\s*\([^)]{1,80}\))?(?:,[^,.;]{1,80},(?=\s+(?:is|are|was|has|became)\b))?"
LINK = (
    r"(?:\s*(?:[,:–—-]|\b(?:is|are|was|were|has been|have been|became|has become|have become|"
    r"operates? as|remains?|has always been|have always been|being)\b))+"
)
# Each word takes the space after it, so there is one way to match and no backtracking.
FILLER = (
    r"\s*(?:(?:now|proud|proudly|to|be|also|today|recently|currently|still|a|an|the|fully|wholly|"
    r"canadian|leading|independent|indirect|majority|direct|operating)\b[\s-]*)*"
)
GROUP_CLAIMS = [
    (r"(?:wholly[- ]owned |majority[- ]owned )?subsidiary of\s+", "a subsidiary of", False),
    (r"division of\s+", "a division of", False),
    (r"(?:owned|controlled)(?: and operated)? by\s+", "owned by", True),
    (r"(?:acquired|purchased|bought) by\s+", "acquired by", False),
    (r"(?:member|part) of\s+", "part of", True),
]
GROUP_TAIL = r"(?:\s+(?:group|family)\b(?:\s+of\s+(?:companies|brands|businesses))?)"
INDEPENDENT_CLAIM = re.compile(
    r"\b(?:(?P<strong>(?:family|founder|employee|owner|women|woman|indigenous|minority|veteran)"
    r"(?: and [\w-]+)?[- ]owned|family business|"
    r"independently[- ]owned|owned by (?:its|our|the) (?:\w+ )?"
    r"(?:founders?|partners|employees|principals|management team|staff|family))"
    r"|locally[- ]owned)\b",
    re.I,
)
GENERAL = re.compile(
    r"^(?:[ ,]+(?:and|&)?\s*[\w-]+)?\s+(?:businesses|companies|brokerages|firms|homes|"
    r"restaurants|clients|enterprises|operations|properties)\b",
    re.I,
)
FRANCHISE_NOTICE = re.compile(
    r"\b(each|all|every|most|offices|locations|franchise(?:e|es|ees|s)?)\b.{0,80}"
    r"\bindependently[- ]owned\b|\bindependently[- ]owned\b.{0,60}\bfranchis",
    re.I,
)
FRANCHISE_OF = re.compile(r"\b(?i:franchise(?:e)? of)\s+" + ORG)
GROUP_NAME = re.compile(ORG + r"\s+(?i:(?:group|family) of (?:companies|brands|businesses))\.?")
UNNAMED_PARENT = re.compile(r"\bour parent (?:company|organi[sz]ation)\b", re.I)
ROLE = r"(?:president|ceo|chief executive officer|founder|principal(?: broker)?|broker|partner)"
OWNER_TITLE = re.compile(
    rf"(?:[A-Z][\w.'’-]+(?: [A-Z][\w.'’-]+){{1,3}}\s*[,–|:-]\s*)?"
    rf"(?i:(?:{ROLE}[ ,/&-]+(?:and )?)+(?:co-?)?owner|(?:co-?)?owner[ ,/&-]+(?:and )?{ROLE}"
    rf"(?:[ ,/&-]+(?:and )?{ROLE})*)"
)
TEAM_PAGE = re.compile(r"team|leadership|people|management|executive|staff", re.I)


def conclude(subject: Subject, evidence: Sequence[Evidence]) -> OwnershipConclusion:
    statements = list(_statements(subject, evidence))
    groups = [s for s in statements if s.ownership is Ownership.PART_OF_GROUP]
    independent = [s for s in statements if s.ownership is Ownership.INDEPENDENT]
    clues = [s for s in statements if s.ownership is Ownership.UNKNOWN]
    other_groups = [c for c in clues if c.parent_name]

    if groups and independent:
        return _unknown(
            "Sources disagree: one describes independent ownership, another a parent",
            [groups[0], independent[0]],
        )
    if independent and other_groups:
        return _unknown(
            f"Described as independently owned, but also linked to {other_groups[0].parent_name}",
            [independent[0], other_groups[0]],
        )
    supporting = groups or independent
    if supporting:
        order = list(Confidence)
        supporting.sort(key=lambda s: order.index(s.confidence or Confidence.LOW))
        best = supporting[0]
        return _supported(
            OwnershipConclusion(
                ownership=best.ownership,
                parent_name=best.parent_name,
                confidence=best.confidence,
                reason=best.reason,
                citations=_citations(supporting),
            ),
            evidence,
        )
    if clues:
        return _unknown(clues[0].reason, clues)
    return _unknown("Nothing that was read states who owns the company", [])


def _unknown(reason: str, clues: Sequence[Statement]) -> OwnershipConclusion:
    return OwnershipConclusion(
        ownership=Ownership.UNKNOWN, reason=reason, citations=_citations(clues)
    )


def _citations(statements: Sequence[Statement]) -> list[Citation]:
    unique = {s.citation.quote.lower(): s.citation for s in reversed(statements)}
    return list(reversed(unique.values()))[:MAX_CITATIONS]


def _supported(
    conclusion: OwnershipConclusion, evidence: Sequence[Evidence]
) -> OwnershipConclusion:
    """The last check: every quote must be in a source that was collected."""
    if conclusion.citations and all(
        any(c.url == i.url and c.quote in f"{i.title}\n{i.excerpt}" for i in evidence)
        for c in conclusion.citations
    ):
        return conclusion
    return _unknown("The conclusion could not be traced to a source", [])


def _statements(subject: Subject, evidence: Sequence[Evidence]) -> Iterator[Statement]:
    records = [item for item in evidence if isinstance(item, CorporateRecord)]
    pages = [item for item in evidence if item.kind is EvidenceKind.COMPANY_WEBSITE]
    articles = [item for item in evidence if item.kind in (EvidenceKind.NEWS, EvidenceKind.WEB)]

    # A website that never names the company may belong to a franchisor or another business.
    named = any(_names(f"{page.title}\n{page.excerpt}", subject.name) for page in pages)
    for page in pages:
        for statement in _read_page(subject, page):
            yield (
                statement
                if named
                else _doubt(
                    statement,
                    "The website does not name this company, so it may describe another one",
                )
            )
    for record in records:
        if reported := _read_record(subject, record, records):
            yield reported
    for article in articles:
        for statement in _read_article(subject, article):
            yield (
                statement
                if _is_same_company(subject, article)
                else _doubt(statement, "May be about another company with a similar name")
            )
    if pages and subject.website and (host := _forwarded_to(subject.website, pages[0].url)):
        yield Statement(
            ownership=Ownership.UNKNOWN,
            reason=f"The company's web address now leads to {host}",
            citation=Citation(url=pages[0].url, quote=pages[0].title),
        )


def _doubt(statement: Statement, reason: str) -> Statement:
    return statement.model_copy(
        update={"ownership": Ownership.UNKNOWN, "reason": reason, "confidence": None}
    )


# Sentences


def _sentences(text: str) -> Iterator[str]:
    for line in text.split("\n"):
        # "Acme Inc. is" is not the end of a sentence: the next word has no capital.
        yield from (s for s in re.split(r"(?<=[.!?])\s+(?=[A-Z\"“])", line) if len(s) <= MAX_QUOTE)


def _read_page(subject: Subject, page: Evidence) -> Iterator[Statement]:
    aliases = [*_aliases(subject), r"we", r"our (?:company|firm|brokerage|business|office)"]
    aliases += [r"the company", r"this (?:office|brokerage|company)"]
    speaker = rf"\b(?:{'|'.join(aliases)})\b{SUFFIX}{ASIDE}"
    for sentence in _sentences(f"{page.title}\n{page.excerpt}"):
        if statement := _group(subject, page, sentence, speaker, Confidence.HIGH):
            yield statement
        elif statement := _independent(page, sentence, speaker):
            yield statement
        elif statement := _page_clue(subject, page, sentence):
            yield statement


def _read_article(subject: Subject, article: Evidence) -> Iterator[Statement]:
    """Someone else's text, so only sentences about the company by its full name count."""
    speaker = rf"\b{_pattern(core_name(subject.name))}\b{SUFFIX}{ASIDE}"
    for sentence in _sentences(f"{article.title}\n{article.excerpt}"):
        if found := _group(subject, article, sentence, speaker, Confidence.MEDIUM):
            yield found


def _group(
    subject: Subject, item: Evidence, sentence: str, speaker: str, confidence: Confidence
) -> Statement | None:
    if HISTORY.search(sentence):
        return None
    for relation, parent in _parents(sentence, speaker, item.kind, subject):
        if not _is_parent(parent, subject):
            continue
        citation = Citation(url=item.url, quote=sentence)
        if relation == "acquired by" and PENDING.search(sentence):
            return Statement(
                ownership=Ownership.UNKNOWN,
                reason=f"A sale to {parent} was announced, but not that it was completed",
                parent_name=parent,
                citation=citation,
            )
        source = "Its website says" if confidence is Confidence.HIGH else "Reported that"
        return Statement(
            ownership=Ownership.PART_OF_GROUP,
            reason=f"{source} it is {relation} {parent}".replace("is acquired", "was acquired"),
            parent_name=parent,
            confidence=confidence,
            citation=citation,
        )
    return None


def _parents(
    sentence: str, speaker: str, kind: EvidenceKind, subject: Subject
) -> Iterator[tuple[str, str]]:
    for claim, relation, needs_proof in GROUP_CLAIMS:
        told = rf"(?i:{speaker}{LINK}{FILLER}{claim}){ORG}(?P<tail>(?i:{GROUP_TAIL}))?"
        bare = rf"^(?i:(?:as\s+)?{FILLER}{claim}){ORG}(?P<tail>(?i:{GROUP_TAIL}))?(?P<rest>.*)$"
        match = re.search(told, sentence)
        if not match and kind is EvidenceKind.COMPANY_WEBSITE:
            match = re.search(bare, sentence)
            if match and not re.match(
                rf"(?i:\W*$|,?\s*(?:{speaker})|(?:\W+\w+){{1,4}}\W*$)", match["rest"]
            ):
                match = None
        if match:
            name = _clean(match["org"])
            # "Part of" and "owned by" are also said of teams, associations and people.
            if needs_proof and not match["tail"] and not ORGANISATION.search(name):
                continue
            yield relation, name

    full_name = _pattern(core_name(subject.name))
    names = "|".join(_aliases(subject)) if kind is EvidenceKind.COMPANY_WEBSITE else full_name
    others = [
        (rf"{ORG},?(?i:\s+(?:is\s+)?the (?:parent|holding) company of (?:{names})\b)", "owned by"),
        (
            rf"{ORG}(?i:\s+(?:has\s+)?(?:(?:completes?|completed|announces?|announced)\s+)?"
            rf"(?:the\s+|its\s+)?(?:acquires|acquired|buys|bought|purchases|purchased|"
            rf"acquisition of|to acquire|to buy)\s+(?:the\s+)?{full_name}\b)"
            r"(?!['’]|\s+(?i:building|portfolio|property|assets|stake|shares|office|site|plaza))",
            "acquired by",
        ),
    ]
    if kind is EvidenceKind.COMPANY_WEBSITE:
        others.append((rf"(?i:\bparent company),?\s+{ORG}", "owned by"))
        others.append((rf"{ORG},?\s+(?i:our parent (?:company|organi[sz]ation))", "owned by"))
    for pattern, relation in others:
        if match := re.search(pattern, sentence):
            yield relation, _clean(match["org"])


def _clean(name: str) -> str:
    name = ORG_TAIL.sub("", re.sub(r"['’]s$", "", name))
    name = re.sub(r"\s+(?:acquires?|has|announces?|completes?)$", "", name, flags=re.I)
    return name if re.search(r"\b(?:Inc|Ltd|Corp|Co)\.$", name) else name.rstrip(".")


def _is_parent(name: str, subject: Subject) -> bool:
    words = set(core_name(name).split())
    return (
        core_name(name) != core_name(subject.name)
        and bool(words - GENERIC_NAME_WORDS)
        and re.search(r"[A-Za-z]{2}", name) is not None
        and not ASSOCIATION.search(name)
    )


def _independent(page: Evidence, sentence: str, speaker: str) -> Statement | None:
    claim = INDEPENDENT_CLAIM.search(sentence)
    if (
        not claim
        or FRANCHISE_NOTICE.search(sentence)
        or HISTORY.search(sentence)
        or PAST.search(sentence)
        or GENERAL.search(sentence[claim.end() :])
    ):
        return None
    before, after = sentence[: claim.start()], sentence[claim.end() :]
    told = re.search(rf"(?i:{speaker}{LINK})(?:\s*[\w%-]+,?){{0,4}}\s*$", before)
    # "Canadian and family-owned." stands alone, "As a family-owned broker, we ..." does not.
    bare = re.fullmatch(r"(?:[\w%-]+,?\s+){0,4}", before) and (
        len(sentence) <= 90 or re.match(rf"(?i:[^,.]{{0,60}},\s*(?:{speaker}))", after)
    )
    if not told and not bare:
        return None
    return Statement(
        ownership=Ownership.INDEPENDENT,
        reason=f"Its website says it is {claim[0].lower()}",
        confidence=Confidence.HIGH if claim["strong"] else Confidence.MEDIUM,
        citation=Citation(url=page.url, quote=sentence),
    )


def _page_clue(subject: Subject, page: Evidence, sentence: str) -> Statement | None:
    citation = Citation(url=page.url, quote=sentence)
    if (match := GROUP_NAME.fullmatch(sentence)) and _is_parent(match["org"], subject):
        return Statement(
            ownership=Ownership.UNKNOWN,
            reason=f"Its website shows the name {sentence}, without saying how they are related",
            parent_name=sentence,
            citation=citation,
        )
    if match := FRANCHISE_OF.search(sentence):
        reason = f"A franchise of {_clean(match['org'])}. The source does not say who owns it"
        return Statement(ownership=Ownership.UNKNOWN, reason=reason, citation=citation)
    if FRANCHISE_NOTICE.search(sentence):
        reason = "A franchise. Its offices are owned separately, but not said by whom"
        return Statement(ownership=Ownership.UNKNOWN, reason=reason, citation=citation)
    if UNNAMED_PARENT.search(sentence):
        reason = "Its website mentions a parent company without naming it"
        return Statement(ownership=Ownership.UNKNOWN, reason=reason, citation=citation)
    if TEAM_PAGE.search(httpx.URL(page.url).path) and OWNER_TITLE.fullmatch(sentence):
        return Statement(
            ownership=Ownership.INDEPENDENT,
            reason="Its team page lists an owner among the people who run it",
            confidence=Confidence.MEDIUM,
            citation=citation,
        )
    return None


# Whether a source is about this company


def _pattern(words: str) -> str:
    return r"[\W_]+".join(re.escape(word) for word in words.split())


def _brand(name: str) -> list[str]:
    """The words before the first generic one: "Acme" in "Acme Insurance Brokers"."""
    brand = []
    for word in core_name(name).split():
        if word in GENERIC_NAME_WORDS:
            break
        brand.append(word)
    return brand


def _aliases(subject: Subject) -> list[str]:
    """How the company's own pages may write its name."""
    names = [core_name(subject.name)]
    brand = _brand(subject.name)
    if len("".join(brand)) >= 4:
        names.append(" ".join(brand))
    initials = "".join(word[0] for word in core_name(subject.name).split())
    if len(initials) >= 3:
        names.append(initials)
    return [_pattern(name) for name in dict.fromkeys(names)]


def _names(text: str, name: str) -> bool:
    """Whether the text gives the name in full, or without its generic last words."""
    brand = _brand(name)
    return mentions(text, name) or (len(brand) >= 2 and mentions(text, " ".join(brand)))


def _distinctive(name: str) -> bool:
    return len(set(core_name(name).split()) - GENERIC_NAME_WORDS) >= 2


def _in_same_place(subject: Subject, text: str) -> bool:
    places = [part.strip().lower() for part in (subject.location or "").split(",")]
    return any(
        len(place) > 3 and place.replace(" ", "").isalpha() and place in text.lower()
        for place in places
    )


def _is_same_company(subject: Subject, article: Evidence) -> bool:
    return _distinctive(subject.name) or _in_same_place(
        subject, f"{article.title} {article.excerpt}"
    )


def _read_record(
    subject: Subject, record: CorporateRecord, records: Sequence[CorporateRecord]
) -> Statement | None:
    citation = Citation(url=record.url, quote=record.excerpt)
    local = _in_same_place(subject, record.city or "")
    if any(_in_same_place(subject, r.city or "") for r in records) and not local:
        return None  # Another entry with this name is in the right city.
    same = local or (len(records) == 1 and record.country == "CA" and _distinctive(subject.name))
    if not same:
        place = ", ".join(part for part in (record.city, record.country) if part)
        return Statement(
            ownership=Ownership.UNKNOWN,
            reason=f"The register has a company of this name in {place}, perhaps another one",
            citation=citation,
        )
    if record.parent_name:
        if not _is_parent(record.parent_name, subject):
            return None
        return Statement(
            ownership=Ownership.PART_OF_GROUP,
            reason=f"The corporate register reports {record.parent_name} as its parent",
            parent_name=record.parent_name,
            confidence=Confidence.HIGH,
            citation=citation,
        )
    if record.no_parent_code == "NATURAL_PERSONS":
        return Statement(
            ownership=Ownership.INDEPENDENT,
            reason="It told the corporate register that people control it, not another company",
            confidence=Confidence.MEDIUM,
            citation=citation,
        )
    return Statement(
        ownership=Ownership.UNKNOWN,
        reason="The corporate register lists it without naming a parent, which proves nothing",
        citation=citation,
    )


def _forwarded_to(website: str, reached: str) -> str | None:
    """The other domain a web address leads to, as happens after a merger or a new name."""
    try:
        listed = httpx.URL(website if "://" in website else f"https://{website}").host
    except httpx.InvalidURL:
        return None
    host = httpx.URL(reached).host.removeprefix("www.")
    listed = listed.lower().removeprefix("www.")
    same = host.split(".")[0] == listed.split(".")[0] or host.endswith("." + listed)
    return None if same or listed.endswith("." + host) else host
