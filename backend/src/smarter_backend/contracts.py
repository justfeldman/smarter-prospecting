"""The HTTP contract. frontend/src/types/research.ts mirrors these models."""

from datetime import date, datetime
from typing import Literal, Self
from uuid import UUID

import httpx
from pydantic import BaseModel, ConfigDict, Field, computed_field, field_validator, model_validator
from pydantic.alias_generators import to_camel
from smarter_ai.lead_fit import Classification, HiddenBy
from smarter_ai.ownership import Ownership
from smarter_ai.relevance import POSSIBLE_RELEVANCE
from smarter_ai.schema import Category, Confidence
from smarter_research.schema import EvidenceKind, SourceStatus

Stage = Literal["identified", "researching", "qualified", "outreach", "conversation", "opportunity"]
LeadStatus = Literal["new", "prospect", "being_worked", "not_a_fit"]
RunStatus = Literal["queued", "collecting", "analyzing", "completed", "failed"]


class ApiModel(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)


class NewCompany(ApiModel):
    name: str = Field(min_length=2, max_length=120)
    website: str | None = Field(default=None, max_length=200)
    ticker: str | None = Field(default=None, pattern=r"^[A-Za-z][A-Za-z0-9.\-]{0,9}$")

    location: str | None = Field(default=None, max_length=120)
    vertical: str | None = None

    @field_validator("name", "website", "ticker", "location", "vertical", mode="before")
    @classmethod
    def strip(cls, value: object) -> object:
        return (value.strip() or None) if isinstance(value, str) else value

    @field_validator("website")
    @classmethod
    def web_address(cls, value: str | None) -> str | None:
        if value is None:
            return None
        url = value if "://" in value else f"https://{value}"
        try:
            parsed = httpx.URL(url)
        except httpx.InvalidURL:
            raise ValueError("Enter a website such as company.com") from None
        if parsed.scheme not in ("http", "https") or "." not in parsed.host or " " in value:
            raise ValueError("Enter a website such as company.com")
        return url


class OwnershipEvidence(ApiModel):
    url: str
    title: str
    publisher: str
    published_on: date | None
    retrieved_at: datetime
    quote: str


class SourceOut(ApiModel):
    source: str
    label: str
    status: SourceStatus
    detail: str


class OwnershipOut(ApiModel):
    """Who owns the company. Says nothing about whether it is a good prospect."""

    ownership: Ownership = Ownership.UNKNOWN
    parent_name: str | None = None
    # True when a person decided. The checked_* fields still say what the sources gave.
    is_manual: bool = False
    note: str | None = None
    decided_at: datetime | None = None

    # None until a check has finished.
    checked_at: datetime | None = None
    checked_ownership: Ownership | None = None
    checked_parent_name: str | None = None
    confidence: Confidence | None = None
    reason: str | None = None
    evidence: list[OwnershipEvidence] = []
    sources: list[SourceOut] = []

    is_checking: bool = False
    # Why the newest check gave no answer, if it failed.
    error: str | None = None


class OwnershipCorrection(ApiModel):
    """None returns the company to what the sources say."""

    ownership: Ownership | None
    parent_name: str | None = Field(default=None, max_length=120)
    note: str | None = Field(default=None, max_length=500)

    @field_validator("parent_name", "note", mode="before")
    @classmethod
    def _blank_is_none(cls, value: object) -> object:
        return (value.strip() or None) if isinstance(value, str) else value

    @model_validator(mode="after")
    def _parent_only_in_a_group(self) -> Self:
        if self.ownership is not Ownership.PART_OF_GROUP:
            self.parent_name = None
        return self


class ChecksQueued(ApiModel):
    queued: int


class Trigger(ApiModel):
    """A recent reported development that may be a reason to call."""

    statement: str
    category: Category
    happened_on: date


class ProspectOut(ApiModel):
    slug: str
    name: str
    website: str | None
    ticker: str | None
    location: str | None
    industry: str | None
    phone: str | None
    employee_range: str | None
    vertical_slug: str | None
    vertical_name: str | None
    stage: Stage
    researched_at: datetime | None
    trigger: Trigger | None
    ownership: OwnershipOut


class StageChange(ApiModel):
    stage: Stage


class VerticalOut(ApiModel):
    slug: str
    name: str
    territory: str
    goal: str
    ideal_prospect: str
    ideal_min_employees: int
    ideal_max_employees: int
    lead_count: int
    # Leads left after the default filters.
    potential_count: int
    new_this_week: int
    being_worked_count: int
    prospect_count: int
    researched_count: int
    acquisition_count: int
    ownership_count: int
    conversation_count: int
    opportunity_count: int
    directory_updated_at: datetime | None


class NewsSourceOut(ApiModel):
    """How far a source has been read. Outside that, silence means nothing."""

    source: str
    label: str
    read_from: datetime
    read_until: datetime
    is_behind: bool
    checked_at: datetime
    error: str | None


class LeadOut(ApiModel):
    id: UUID
    name: str
    description: str
    employee_range: str | None
    min_employees: int | None
    address: str
    phone: str | None
    website: str | None
    location_count: int
    is_new: bool
    status: LeadStatus
    company_slug: str | None
    classification: Classification
    classification_reason: str
    # True when a person set the classification.
    is_manual: bool
    hidden_by: HiddenBy | None
    is_ideal_size: bool
    ownership: OwnershipOut
    trigger: Trigger | None


class LeadClassification(ApiModel):
    """None returns the lead to the rules."""

    classification: Classification | None


class IdealSize(ApiModel):
    ideal_min_employees: int = Field(ge=0, le=100_000)
    ideal_max_employees: int = Field(ge=0, le=100_000)

    @model_validator(mode="after")
    def _in_order(self) -> Self:
        if self.ideal_min_employees > self.ideal_max_employees:
            raise ValueError("The smallest size must not be above the largest")
        return self


class LeadDecision(ApiModel):
    decision: Literal["being_worked", "not_a_fit"] | None


class RunSummary(ApiModel):
    id: UUID
    company_slug: str
    company_name: str
    is_sample: bool
    status: RunStatus
    error: str | None
    created_at: datetime
    finished_at: datetime | None
    finding_count: int


class EvidenceOut(ApiModel):
    id: UUID
    kind: EvidenceKind
    url: str
    title: str
    publisher: str
    published_on: date | None
    seen_on: date | None
    retrieved_at: datetime


class FindingOut(ApiModel):
    id: UUID
    category: Category
    statement: str
    published_on: date | None
    confidence: Confidence
    confidence_reason: str
    evidence: list[EvidenceOut]
    is_reason_to_call: bool

    @computed_field
    def possible_relevance(self) -> str | None:
        """An inference about the category, not a reported fact."""
        return POSSIBLE_RELEVANCE.get(self.category)


class CompanyNews(ApiModel):
    name: str
    # Set once the company is a prospect.
    company_slug: str | None
    findings: list[FindingOut]
    # Articles that name the company and report nothing we recognise.
    mentions: list[EvidenceOut]


class NewsOut(ApiModel):
    companies: list[CompanyNews]
    sources: list[NewsSourceOut]


class RunDetail(RunSummary):
    analyzer: str | None
    sources: list[SourceOut]
    evidence_count: int
    findings: list[FindingOut]


class ProviderOut(ApiModel):
    name: str
    label: str
    configured: bool
