"""What the engine takes in and gives back. No storage, HTTP API or AI concerns."""

from datetime import UTC, date, datetime
from enum import StrEnum

from pydantic import BaseModel, Field


class Subject(BaseModel):
    """The company to research."""

    slug: str
    name: str
    website: str | None = None
    ticker: str | None = None
    # City or address, used to tell apart companies with similar names.
    location: str | None = None
    # Fictional companies only ever read bundled sample sources.
    is_sample: bool = False


class EvidenceKind(StrEnum):
    COMPANY_WEBSITE = "company_website"
    NEWS = "news"
    WEB = "web"
    FILING = "filing"
    CORPORATE_RECORD = "corporate_record"


class Evidence(BaseModel):
    """One captured source, exactly as published. Never contains analysis."""

    kind: EvidenceKind
    url: str
    title: str
    publisher: str
    # None when the source does not state a date. Never guessed.
    published_on: date | None = None
    # When a news index first saw it. Shown as such, never as a publication date.
    seen_on: date | None = None
    retrieved_at: datetime = Field(default_factory=lambda: datetime.now(UTC))
    excerpt: str
    # Codes supplied by the source itself, such as SEC 8-K item numbers.
    source_codes: list[str] = Field(default_factory=list)


class CorporateRecord(Evidence):
    """An entry in a register of legal entities, with the parent it reports."""

    legal_name: str
    city: str | None = None
    country: str | None = None
    parent_name: str | None = None
    # The register's own code for why no parent is reported. It rarely means there is none.
    no_parent_code: str | None = None


class SourceStatus(StrEnum):
    PENDING = "pending"
    COLLECTING = "collecting"
    COLLECTED = "collected"
    EMPTY = "empty"  # The source answered and had nothing.
    UNAVAILABLE = "unavailable"  # The source could not be read. Nothing is known.
    NOT_CONFIGURED = "not_configured"  # Credentials are missing.
    SKIPPED = "skipped"  # Does not apply to this company.


class SourceStarted(BaseModel):
    source: str


class SourceFinished(BaseModel):
    source: str
    status: SourceStatus
    detail: str
    evidence: list[Evidence] = Field(default_factory=list)


EngineEvent = SourceStarted | SourceFinished
