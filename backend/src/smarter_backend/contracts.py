"""The HTTP contract. frontend/src/types/research.ts mirrors these models."""

from datetime import date, datetime
from typing import Literal
from uuid import UUID

import httpx
from pydantic import BaseModel, ConfigDict, Field, field_validator
from pydantic.alias_generators import to_camel
from smarter_ai.schema import Category, Confidence
from smarter_research.schema import EvidenceKind, SourceStatus

RunStatus = Literal["queued", "collecting", "analyzing", "completed", "failed"]


class ApiModel(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)


class NewCompany(ApiModel):
    name: str = Field(min_length=2, max_length=120)
    website: str | None = Field(default=None, max_length=200)
    ticker: str | None = Field(default=None, pattern=r"^[A-Za-z][A-Za-z0-9.\-]{0,9}$")

    @field_validator("name", "website", "ticker", mode="before")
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


class CompanyOut(ApiModel):
    slug: str
    name: str
    website: str | None
    ticker: str | None
    is_sample: bool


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


class SourceOut(ApiModel):
    source: str
    label: str
    status: SourceStatus
    detail: str


class EvidenceOut(ApiModel):
    id: UUID
    kind: EvidenceKind
    url: str
    title: str
    publisher: str
    published_on: date | None
    retrieved_at: datetime


class FindingOut(ApiModel):
    id: UUID
    category: Category
    statement: str
    published_on: date | None
    confidence: Confidence
    confidence_reason: str
    evidence: list[EvidenceOut]


class RunDetail(RunSummary):
    analyzer: str | None
    sources: list[SourceOut]
    evidence_count: int
    findings: list[FindingOut]


class ProviderOut(ApiModel):
    name: str
    label: str
    configured: bool
