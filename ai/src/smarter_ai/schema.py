"""The structured result of analysing evidence."""

from datetime import date
from enum import StrEnum
from typing import Protocol

from pydantic import BaseModel, Field
from smarter_research.schema import Evidence, Subject


class Category(StrEnum):
    PROFILE = "profile"
    ACQUISITION = "acquisition"
    OWNERSHIP = "ownership"
    EXPANSION = "expansion"
    LEADERSHIP = "leadership"
    FINANCING = "financing"
    CONTRACT = "contract"
    RESULTS = "results"
    RISK = "risk"


class Confidence(StrEnum):
    HIGH = "high"
    MEDIUM = "medium"
    LOW = "low"


class Finding(BaseModel):
    category: Category
    statement: str
    # The date the source was published, when it states one.
    published_on: date | None
    confidence: Confidence
    confidence_reason: str
    # Must match URLs in the evidence that was analysed.
    evidence_urls: list[str] = Field(min_length=1)


class Analyzer(Protocol):
    """Turns evidence into findings. It cannot fetch anything itself."""

    name: str

    def analyze(self, subject: Subject, evidence: list[Evidence]) -> list[Finding]: ...


def reject_unsupported(findings: list[Finding], evidence: list[Evidence]) -> list[Finding]:
    """Drop any finding that cites a source we did not collect. Applies to every analyzer."""
    known = {item.url for item in evidence}
    return [f for f in findings if set(f.evidence_urls) <= known]
