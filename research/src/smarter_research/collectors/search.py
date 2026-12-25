"""Web and news search, through any provider that implements SearchProvider."""

import time
from datetime import date
from typing import Any, Protocol

import httpx
from bs4 import BeautifulSoup
from pydantic import BaseModel

from smarter_research.collectors.base import NotConfigured, SourceUnavailable
from smarter_research.collectors.website import parse_date
from smarter_research.names import mentions, search_name
from smarter_research.schema import Evidence, EvidenceKind, Subject


class SearchResult(BaseModel):
    url: str
    title: str
    snippet: str
    publisher: str
    published_on: date | None


class SearchProvider(Protocol):
    label: str

    def is_configured(self) -> bool: ...

    def news(self, query: str) -> list[SearchResult]: ...

    def web(self, query: str) -> list[SearchResult]: ...


class BraveSearch:
    label = "Brave Search"
    _base = "https://api.search.brave.com/res/v1"

    def __init__(self, api_key: str | None, client: httpx.Client | None = None) -> None:
        self._key = api_key
        self._client = client or httpx.Client(timeout=15)

    def is_configured(self) -> bool:
        return bool(self._key)

    def news(self, query: str) -> list[SearchResult]:
        return self._parse(self._get("news/search", query).get("results"))

    def web(self, query: str) -> list[SearchResult]:
        return self._parse((self._get("web/search", query).get("web") or {}).get("results"))

    def _get(self, path: str, query: str) -> dict[str, Any]:
        params = {"q": query, "count": "20", "freshness": "py"}
        for attempt in (1, 2):
            try:
                response = self._client.get(
                    f"{self._base}/{path}",
                    params=params,
                    headers={"X-Subscription-Token": self._key or ""},
                )
            except httpx.HTTPError as error:
                raise SourceUnavailable(
                    f"Could not reach {self.label} ({type(error).__name__})"
                ) from error
            if response.status_code != 429 or attempt == 2:
                break
            time.sleep(1.5)  # Entry plans allow one request a second.
        # An invalid key is answered with 422 and this code.
        if response.status_code in (401, 403) or "SUBSCRIPTION_TOKEN_INVALID" in response.text:
            raise SourceUnavailable(f"{self.label} rejected the API key")
        if not response.is_success:
            raise SourceUnavailable(f"{self.label} answered with HTTP {response.status_code}")
        try:
            data = response.json()
        except ValueError as error:
            raise SourceUnavailable(f"{self.label} returned an unexpected format") from error
        return data if isinstance(data, dict) else {}

    @staticmethod
    def _parse(results: object) -> list[SearchResult]:
        parsed = []
        for item in results if isinstance(results, list) else []:
            url = item.get("url", "")
            if url.startswith(("https://", "http://")) and item.get("title"):
                parsed.append(
                    SearchResult(
                        url=url,
                        title=_plain(item["title"]),
                        snippet=_plain(item.get("description") or ""),
                        publisher=httpx.URL(url).host.removeprefix("www."),
                        published_on=parse_date(item.get("page_age")),
                    )
                )
        return parsed


def _plain(text: str) -> str:
    """Search results mark matches with HTML tags."""
    return BeautifulSoup(text, "html.parser").get_text().strip()


class SearchCollector:
    """Runs the queries and keeps only results that name the company."""

    name = "web_search"

    def __init__(self, provider: SearchProvider) -> None:
        self._provider = provider
        self.label = f"News and web search ({provider.label})"

    def is_configured(self) -> bool:
        return self._provider.is_configured()

    def collect(self, subject: Subject) -> list[Evidence]:
        if not self.is_configured():
            raise NotConfigured(f"{self._provider.label} has no API key")
        name = f'"{search_name(subject.name)}"'
        searches = [
            (EvidenceKind.NEWS, self._provider.news, name),
            (EvidenceKind.NEWS, self._provider.news, f"{name} acquisition OR merger"),
            (EvidenceKind.NEWS, self._provider.news, f"{name} expansion OR new facility"),
            (EvidenceKind.WEB, self._provider.web, f"{name} financing OR contract OR appoints"),
        ]
        found: dict[str, Evidence] = {}
        for kind, search, query in searches:
            for result in search(query):
                if mentions(f"{result.title} {result.snippet}", subject.name):
                    found.setdefault(
                        result.url,
                        Evidence(
                            kind=kind,
                            url=result.url,
                            title=result.title,
                            publisher=result.publisher,
                            published_on=result.published_on,
                            excerpt=result.snippet or result.title,
                        ),
                    )
        return list(found.values())
