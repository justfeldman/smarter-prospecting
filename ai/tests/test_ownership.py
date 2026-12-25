"""All companies here are fictional."""

import time

import pytest
from smarter_ai.ownership import Ownership, OwnershipConclusion, conclude
from smarter_research.schema import CorporateRecord, Evidence, EvidenceKind, Subject

SUBJECT = Subject(
    slug="x",
    name="Tamarind Ridge Insurance Brokers Ltd.",
    website="tamarindridge.example",
    location="1 Main St, Mississauga, L5T 1A1",
)
SITE = "https://tamarindridge.example"


def page(text: str, path: str = "", title: str = "Tamarind Ridge Insurance Brokers") -> Evidence:
    return Evidence(
        kind=EvidenceKind.COMPANY_WEBSITE,
        url=SITE + path,
        title=title,
        publisher="Tamarind Ridge",
        excerpt=text,
    )


def article(title: str, text: str = "") -> Evidence:
    return Evidence(
        kind=EvidenceKind.NEWS,
        url="https://news.example/1",
        title=title,
        publisher="news.example",
        excerpt=text or title,
    )


def record(
    parent: str | None = None, city: str = "MISSISSAUGA", country: str = "CA", code: str = ""
) -> CorporateRecord:
    return CorporateRecord(
        kind=EvidenceKind.CORPORATE_RECORD,
        url=f"https://register.example/{city}",
        title="Tamarind Ridge",
        publisher="Register",
        excerpt=f"Parent: {parent}",
        legal_name="Tamarind Ridge Insurance Brokers Ltd.",
        city=city,
        country=country,
        parent_name=parent,
        no_parent_code=code or None,
    )


def read(*evidence: Evidence, subject: Subject = SUBJECT) -> OwnershipConclusion:
    return conclude(subject, evidence)


@pytest.mark.parametrize(
    ("text", "parent"),
    [
        ("Tamarind Ridge is a wholly owned subsidiary of Osprey Holdings Inc.", "Osprey Holdings"),
        ("We are proud to be part of the Osprey family of companies.", "Osprey"),
        ("TRIB is a member of the Osprey group of companies, with 100 firms.", "Osprey"),
        ("A division of Osprey Financial Services", "Osprey Financial Services"),
        ("As a division of Osprey, we offer more choice.", "Osprey"),
        ("Tamarind Ridge Insurance Brokers Ltd. was acquired by Osprey in 2021.", "Osprey"),
        ("Tamarind Ridge Insurance Brokers Ltd. (TRIB), a Peel firm, is owned by Osprey Capital.",
         "Osprey Capital"),
        ("She joined from parent company Osprey Corporation in Oakville.", "Osprey Corporation"),
        ("Osprey Inc., the holding company of Tamarind Ridge, was founded in 1980.", "Osprey Inc."),
        ("Osprey Acquires Tamarind Ridge Insurance Brokers", "Osprey"),
    ],
)  # fmt: skip
def test_a_named_parent_is_found(text: str, parent: str) -> None:
    found = read(page(text))
    assert found.ownership is Ownership.PART_OF_GROUP, found
    assert (found.parent_name or "").removesuffix(" Inc.") == parent.removesuffix(" Inc.")
    assert found.citations[0].quote == text
    assert found.citations[0].url == SITE


@pytest.mark.parametrize(
    "text",
    [
        "Canadian and family-owned.",
        "We are a family-owned brokerage serving Peel.",
        "As a proudly family-owned brokerage, we answer the phone.",
        "Tamarind Ridge is owned by its founders.",
        "Tamarind Ridge has been family owned since 1962.",
        "This office is independently owned and operated.",
        "Locally owned and operated",
    ],
)
def test_independence_needs_a_statement_about_ownership(text: str) -> None:
    found = read(page(text))
    assert found.ownership is Ownership.INDEPENDENT, found
    assert found.citations[0].quote == text


@pytest.mark.parametrize(
    "text",
    [
        "Tamarind Ridge has served Peel since 1962.",
        # Independent of insurers, which says nothing about who owns the broker.
        "As an independent brokerage, we represent many insurers.",
        "We are an independent broker.",
        "Owned by Canadians, serving Canadians.",
        "We are a privately held company.",
        # About other people.
        "We insure family-owned businesses across Peel.",
        "We are experts in family-owned businesses.",
        "Family-owned restaurants trust us.",
        "Our client Birch Foods is a subsidiary of Osprey Holdings Inc.",
        "We help companies owned by Osprey Holdings Inc.",
        "We are a member of the Insurance Brokers Association of Ontario.",
        "We are part of the Mississauga Chamber of Commerce group.",
        "You are part of a community that shares spaces.",
        "We are part of your team.",
        "Osprey acquires Tamarind Ridge Insurance Brokers' old building.",
        # No longer true, or never was.
        "Tamarind Ridge was founded in 1962 as a family-owned business.",
        "Tamarind Ridge was formerly a division of Osprey Holdings Inc.",
        "We are not owned by Osprey Insurance Company.",
        # Itself.
        "Tamarind Ridge Commercial, a division of Tamarind Ridge Insurance Brokers Ltd.",
        "Tamarind Ridge acquires Osprey Insurance.",
    ],
)
def test_other_wording_proves_nothing(text: str) -> None:
    assert read(page(text)).ownership is Ownership.UNKNOWN, read(page(text))


def test_nothing_found_is_never_independent() -> None:
    assert read().ownership is Ownership.UNKNOWN
    assert read(record(code="NO_KNOWN_PERSON")).ownership is Ownership.UNKNOWN
    assert read(record(code="NON_PUBLIC")).ownership is Ownership.UNKNOWN
    unknown = read(page("Insurance for homes and cars across Peel."))
    assert (unknown.confidence, unknown.citations) == (None, [])


def test_corporate_records() -> None:
    parent = read(record("Osprey Holdings plc"))
    assert (parent.ownership, parent.parent_name) == (
        Ownership.PART_OF_GROUP,
        "Osprey Holdings plc",
    )
    assert read(record(code="NATURAL_PERSONS")).ownership is Ownership.INDEPENDENT


def test_a_company_of_the_same_name_elsewhere_is_only_a_clue() -> None:
    abroad = read(record("Osprey Holdings plc", city="LEEDS", country="GB"))
    assert abroad.ownership is Ownership.UNKNOWN
    assert "LEEDS, GB" in abroad.reason and abroad.citations
    # With one in the right city, the other is ignored.
    both = read(record("Osprey plc", city="LEEDS", country="GB"), record("Birch Capital Inc."))
    assert both.parent_name == "Birch Capital Inc."


def test_news_about_an_ambiguous_name_is_only_a_clue() -> None:
    vague = Subject(slug="x", name="Summit Insurance", location="1 Main St, Mississauga, L5T 1A1")
    story = article("Osprey Group acquires Summit Insurance")
    assert read(story, subject=vague).ownership is Ownership.UNKNOWN
    assert "similar name" in read(story, subject=vague).reason
    local = article(
        "Osprey Group acquires Summit Insurance", "Summit Insurance is based in Mississauga."
    )
    assert read(local, subject=vague).parent_name == "Osprey Group"
    # A longer name is another company.
    longer = article("Osprey Group acquires Tamarind Ridge Foods")
    assert read(longer).citations == []


def test_an_announced_sale_is_not_a_completed_one() -> None:
    found = read(article("Osprey Group to acquire Tamarind Ridge Insurance Brokers"))
    assert found.ownership is Ownership.UNKNOWN
    assert "not that it was completed" in found.reason


def test_franchises() -> None:
    notice = read(page("Each office is independently owned and operated."))
    assert notice.ownership is Ownership.UNKNOWN
    assert "franchise" in notice.reason
    brand = read(page("Tamarind Ridge is a franchise of Osprey Realty."))
    assert brand.ownership is Ownership.UNKNOWN
    assert "A franchise of Osprey Realty" in brand.reason
    # The brand's site, listed as the franchisee's website, describes the brand.
    osprey = page("We are a family-owned company.", title="Osprey Realty")
    assert read(osprey).ownership is Ownership.UNKNOWN
    assert "does not name this company" in read(osprey).reason


def test_disagreement_is_left_to_a_person() -> None:
    family = page("We are a family-owned brokerage.")
    sold = read(family, article("Osprey Group acquires Tamarind Ridge Insurance Brokers"))
    assert sold.ownership is Ownership.UNKNOWN
    assert len(sold.citations) == 2
    linked = read(family, page("Osprey Group of Companies", "/about"))
    assert linked.ownership is Ownership.UNKNOWN
    assert "Osprey Group of Companies" in linked.reason


def test_owner_on_the_team_page_but_not_in_a_testimonial() -> None:
    assert read(page("Dana Whitlock, President & Owner", "/our-team")).ownership is (
        Ownership.INDEPENDENT
    )
    assert read(page("Dana Whitlock, President & Owner")).ownership is Ownership.UNKNOWN


def test_an_unnamed_parent_and_a_forwarded_address_are_clues() -> None:
    assert "without naming it" in read(page("Training is run by our parent company.")).reason
    moved = page("Insurance for homes and cars across Peel.")
    moved = moved.model_copy(update={"url": "https://www.osprey.example/"})
    assert "leads to osprey.example" in read(moved).reason


@pytest.mark.parametrize(
    "text",
    [
        "we " + "is , - " * 60, "We are " + "now a " * 60, "A " * 190, "Osprey & " * 40,
        "Tamarind Ridge " + "inc " * 90, "Owner, " * 55, "family and family " * 20,
        "Tamarind Ridge (" + "a, " * 120, "each " * 78, "President, " * 35 + "x",
        "A-" * 190, "we" + " " * 390 + "x", "Tamarind Ridge" + "-" * 380,
    ],
)  # fmt: skip
def test_hostile_text_is_read_quickly(text: str) -> None:
    started = time.monotonic()
    read(page("\n".join([text[:390]] * 5), "/our-team"))
    assert time.monotonic() - started < 1
