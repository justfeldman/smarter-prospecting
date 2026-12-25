"""Free news search through the GDELT Project (https://www.gdeltproject.org/). No key needed.

GDELT covers the last three months. It returns a headline and the date it saw the article, not
the publication date, so each article is opened to read its own date and text where allowed.
"""

import re
import time
from collections.abc import Callable
from datetime import date, datetime

import httpx
from bs4 import BeautifulSoup

from smarter_research.collectors.base import NotApplicable, SourceUnavailable
from smarter_research.collectors.website import published_date
from smarter_research.http import PublicWebFetcher
from smarter_research.names import mentions, search_name
from smarter_research.schema import Evidence, EvidenceKind, Subject

URL = "https://api.gdeltproject.org/api/v2/doc/doc"
MAX_ARTICLES = 8
# GDELT asks for at least five seconds between requests.
RETRIES = 2
RETRY_SECONDS = 7
# After it refuses or fails to answer, leave it alone for a while.
PAUSE_SECONDS = 300
OWNERSHIP_TERMS = "(acquires OR acquired OR acquisition OR subsidiary OR merger)"


class GdeltCollector:
    name = "gdelt_news"
    label = "News (GDELT)"

    def __init__(
        self,
        fetcher: PublicWebFetcher,
        client: httpx.Client | None = None,
        sleep: Callable[[float], object] = time.sleep,
        terms: str = "",
    ) -> None:
        self._terms = terms
        self._paused_until = float("-inf")
        self._sleep = sleep
        self._fetcher = fetcher
        self._client = client or httpx.Client(timeout=30)

    def is_configured(self) -> bool:
        return True

    def collect(self, subject: Subject) -> list[Evidence]:
        evidence: dict[str, Evidence] = {}
        for article in self._search(search_name(subject.name))[:MAX_ARTICLES]:
            title = article.get("title", "").strip()
            url = article.get("url", "")
            if not title or not url.startswith(("http://", "https://")):
                continue
            # Syndicated copies share a headline.
            if item := self._read(url, title, article, subject):
                evidence.setdefault(title.lower(), item)
        return list(evidence.values())

    def _search(self, name: str) -> list[dict[str, str]]:
        if time.monotonic() < self._paused_until:
            raise SourceUnavailable("GDELT is not answering. Try again in a few minutes")
        params = {
            "query": f'"{name}" {self._terms} sourcelang:english'.replace("  ", " "),
            "mode": "artlist",
            "format": "json",
            "maxrecords": "25",
            "timespan": "3months",
            "sort": "datedesc",
        }
        try:
            response = self._client.get(URL, params=params)
            for _ in range(RETRIES):
                if response.status_code != 429:
                    break
                self._sleep(RETRY_SECONDS)
                response = self._client.get(URL, params=params)
        except httpx.HTTPError as error:
            self._paused_until = time.monotonic() + PAUSE_SECONDS
            raise SourceUnavailable(f"Could not reach GDELT ({type(error).__name__})") from error
        if response.status_code == 429:
            self._paused_until = time.monotonic() + PAUSE_SECONDS
            raise SourceUnavailable("GDELT is limiting requests. Try again in a few minutes")
        if not response.is_success:
            raise SourceUnavailable(f"GDELT answered with HTTP {response.status_code}")
        try:
            articles = response.json().get("articles", [])
        except (ValueError, AttributeError) as error:
            # Problems with the query arrive as plain text with a success status.
            if "too short" in response.text or "too common" in response.text:
                raise NotApplicable("This name is too short or common to search for") from error
            raise SourceUnavailable("GDELT returned an unexpected format") from error
        return articles if isinstance(articles, list) else []

    def _read(
        self, url: str, title: str, article: dict[str, str], subject: Subject
    ) -> Evidence | None:
        published, sentences = None, []
        try:
            response = self._fetcher.get(url)
            if response.is_success:
                page = BeautifulSoup(response.content, "html.parser")
                published = published_date(page)
                text = " ".join(p.get_text(" ", strip=True) for p in page.find_all("p"))
                sentences = [
                    s for s in re.split(r"(?<=[.!?])\s+", text) if mentions(s, subject.name)
                ]
        except SourceUnavailable:
            pass  # The headline alone can still name the company.
        if not sentences and not mentions(title, subject.name):
            return None
        return Evidence(
            kind=EvidenceKind.NEWS,
            url=url,
            title=title,
            publisher=article.get("domain") or httpx.URL(url).host,
            published_on=published,
            seen_on=_seen(article.get("seendate", "")),
            excerpt=" ".join(sentences)[:1500] or title,
        )


def _seen(value: str) -> date | None:
    try:
        return datetime.strptime(value[:8], "%Y%m%d").date()
    except ValueError:
        return None
