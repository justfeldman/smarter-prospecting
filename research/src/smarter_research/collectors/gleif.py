"""The global register of legal entities (https://www.gleif.org/). Free, no key.

Entities report their accounting parent, or why they do not. Mostly larger companies are in it,
so a company that is missing says nothing about who owns it.
"""

from typing import Any
from urllib.parse import urlencode

from smarter_research.collectors.base import SourceUnavailable
from smarter_research.http import PublicWebFetcher
from smarter_research.names import core_name, search_name
from smarter_research.schema import CorporateRecord, Evidence, EvidenceKind, Subject

API = "https://api.gleif.org/api/v1/lei-records"
RECORD = "https://search.gleif.org/#/record/"
MAX_MATCHES = 4
# The register's published meaning of each code.
NO_PARENT = {
    "NATURAL_PERSONS": "It is controlled by natural persons, with no legal entity in between",
    "NO_KNOWN_PERSON": "No person or entity is known to control it",
    "NON_CONSOLIDATING": "Its parents do not prepare consolidated accounts",
    "NO_LEI": "Its parent is not in the register",
    "NON_PUBLIC": "Information about its parent is not public",
}


class GleifCollector:
    name = "gleif"
    label = "Corporate register (GLEIF)"

    def __init__(self, fetcher: PublicWebFetcher) -> None:
        self._fetcher = fetcher

    def is_configured(self) -> bool:
        return True

    def collect(self, subject: Subject) -> list[Evidence]:
        found = self._get(
            API, {"filter[entity.legalName]": search_name(subject.name), "page[size]": "50"}
        )
        # The search also returns longer names. Those are other companies.
        matches = [
            record
            for record in found or []
            if record["attributes"]["entity"]["status"] == "ACTIVE"
            and core_name(record["attributes"]["entity"]["legalName"]["name"])
            == core_name(subject.name)
        ]
        return [self._read(record) for record in matches[:MAX_MATCHES]]

    def _read(self, record: dict[str, Any]) -> CorporateRecord:
        attributes = record["attributes"]
        entity = attributes["entity"]
        address = entity["legalAddress"]
        name = entity["legalName"]["name"]
        parent, code = self._parent(record, "direct-parent")
        if parent is None:
            ultimate, _ = self._parent(record, "ultimate-parent")
            parent = ultimate
        if parent:
            statement = f"Consolidated in the accounts of {parent}."
        else:
            statement = f"No parent reported. {NO_PARENT.get(code or '', 'No reason is given')}."
        updated = (attributes.get("registration") or {}).get("lastUpdateDate") or ""
        return CorporateRecord(
            kind=EvidenceKind.CORPORATE_RECORD,
            url=f"{RECORD}{record['id']}",
            title=f"{name}, {address.get('city')}, {address.get('country')}",
            publisher="Global LEI Foundation",
            excerpt=f"{name}: {statement}"
            + (f" Record last updated {updated[:10]}." if updated else ""),
            legal_name=name,
            city=address.get("city"),
            country=address.get("country"),
            parent_name=parent,
            no_parent_code=None if parent else code,
        )

    def _parent(self, record: dict[str, Any], relationship: str) -> tuple[str | None, str | None]:
        """The parent's name, or the code for why none is reported."""
        links = record.get("relationships", {}).get(relationship, {}).get("links", {})
        if url := links.get("lei-record"):
            parent = self._get(url)
            return (parent["attributes"]["entity"]["legalName"]["name"] if parent else None), None
        if url := links.get("reporting-exception"):
            exception = self._get(url)
            return None, exception["attributes"]["reason"] if exception else None
        return None, None

    def _get(self, url: str, params: dict[str, str] | None = None) -> Any:
        response = self._fetcher.get(f"{url}?{urlencode(params)}" if params else url)
        if response.status_code == 404:
            return None
        if not response.is_success:
            raise SourceUnavailable(f"The register answered with HTTP {response.status_code}")
        try:
            return response.json()["data"]
        except (ValueError, KeyError, TypeError) as error:
            raise SourceUnavailable("The register returned an unexpected format") from error
