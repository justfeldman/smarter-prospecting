"""Current reports (Form 8-K) from SEC EDGAR, for companies listed in the US."""

from datetime import UTC, date, datetime, timedelta
from typing import Any

import httpx

from smarter_research.collectors.base import NotApplicable, SourceUnavailable
from smarter_research.http import PublicWebFetcher
from smarter_research.names import core_name
from smarter_research.schema import Evidence, EvidenceKind, Subject

TICKERS_URL = "https://www.sec.gov/files/company_tickers.json"
SUBMISSIONS_URL = "https://data.sec.gov/submissions/CIK{cik:010d}.json"
DOCUMENT_URL = "https://www.sec.gov/Archives/edgar/data/{cik}/{accession}/{document}"
LOOKBACK = timedelta(days=730)
MAX_FILINGS = 25

# Official item titles, for the items that matter to a banker.
ITEM_TITLES = {
    "1.01": "Entry into a Material Definitive Agreement",
    "1.02": "Termination of a Material Definitive Agreement",
    "1.03": "Bankruptcy or Receivership",
    "2.01": "Completion of Acquisition or Disposition of Assets",
    "2.02": "Results of Operations and Financial Condition",
    "2.03": "Creation of a Direct Financial Obligation",
    "2.04": "Triggering Events That Accelerate a Direct Financial Obligation",
    "2.05": "Costs Associated with Exit or Disposal Activities",
    "2.06": "Material Impairments",
    "3.01": "Notice of Delisting",
    "5.01": "Changes in Control of Registrant",
    "5.02": "Departure or Appointment of Directors or Certain Officers",
}


class EdgarCollector:
    name = "sec_edgar"
    label = "SEC filings"

    def __init__(self, fetcher: PublicWebFetcher) -> None:
        self._fetcher = fetcher

    def is_configured(self) -> bool:
        return True

    def collect(self, subject: Subject) -> list[Evidence]:
        cik = self._find_cik(subject)
        if cik is None:
            if subject.ticker:
                return []
            raise NotApplicable("No US-listed company has exactly this name")

        filer = self._json(SUBMISSIONS_URL.format(cik=cik))
        try:
            recent = filer["filings"]["recent"]
            rows = list(
                zip(
                    recent["form"],
                    recent["filingDate"],
                    recent["accessionNumber"],
                    recent["primaryDocument"],
                    recent["items"],
                    strict=True,
                )
            )
        except (KeyError, TypeError, ValueError) as error:
            raise SourceUnavailable("SEC EDGAR returned an unexpected format") from error

        earliest = datetime.now(UTC).date() - LOOKBACK
        evidence = []
        for form, filed, accession, document, items in rows:
            filed_on = date.fromisoformat(filed)
            codes = [c for c in items.split(",") if c in ITEM_TITLES]
            if form != "8-K" or not codes or filed_on < earliest:
                continue
            titles = "; ".join(ITEM_TITLES[c] for c in codes)
            evidence.append(
                Evidence(
                    kind=EvidenceKind.FILING,
                    url=DOCUMENT_URL.format(
                        cik=cik, accession=accession.replace("-", ""), document=document
                    ),
                    title=f"Form 8-K: {titles}",
                    publisher="SEC EDGAR",
                    published_on=filed_on,
                    excerpt=f"{filer.get('name', subject.name)} filed Form 8-K. Items: {titles}.",
                    source_codes=[f"8-K:{c}" for c in codes],
                )
            )
        return evidence[:MAX_FILINGS]

    def _find_cik(self, subject: Subject) -> int | None:
        """Match on ticker, or on the exact name. Near matches could be another company."""
        listed = self._json(TICKERS_URL).values()
        for entry in listed:
            if subject.ticker:
                matched = entry["ticker"].upper() == subject.ticker.upper()
            else:
                matched = core_name(entry["title"]) == core_name(subject.name)
            if matched:
                return int(entry["cik_str"])
        return None

    def _json(self, url: str) -> dict[str, Any]:
        # EDGAR's published data files are meant for programs; robots.txt is still checked.
        response: httpx.Response = self._fetcher.get(url)
        if not response.is_success:
            raise SourceUnavailable(f"SEC EDGAR answered with HTTP {response.status_code}")
        try:
            data = response.json()
        except ValueError as error:
            raise SourceUnavailable("SEC EDGAR returned an unexpected format") from error
        if not isinstance(data, dict):
            raise SourceUnavailable("SEC EDGAR returned an unexpected format")
        return data
