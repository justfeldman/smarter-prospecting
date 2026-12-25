"""News read in bulk and compared with every company at once. No keys needed.

Add a `NewsSource` to `news_sources` to connect another.
"""

import gzip
import json
import re
from collections.abc import Callable, Iterable
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, date, datetime, timedelta
from email.utils import parsedate_to_datetime
from typing import NamedTuple, Protocol

import httpx
from bs4 import BeautifulSoup, Tag

from smarter_research.collectors.base import SourceUnavailable
from smarter_research.collectors.website import parse_date, published_date
from smarter_research.http import PublicWebFetcher
from smarter_research.names import names_company
from smarter_research.news.watchlist import Watchlist
from smarter_research.schema import Evidence, EvidenceKind

MAX_EXCERPT = 1_500


class Match(NamedTuple):
    company: str
    article: Evidence


class NewsBatch(NamedTuple):
    matches: list[Match]
    # How far back this read reached, at most `since`.
    read_from: datetime
    # Everything the source had up to here has been read.
    read_until: datetime
    # True when more is waiting now.
    is_behind: bool


class NewsSource(Protocol):
    @property
    def name(self) -> str: ...

    @property
    def label(self) -> str: ...

    def read(self, since: datetime, watchlist: Watchlist) -> NewsBatch: ...


class GdeltNews:
    """GDELT's bulk list of the world's online news: headline, summary and when it was seen.

    Per-company searches of its API are limited to one in five seconds. GDELT asks anyone needing
    more to use these files.
    """

    name = "gdelt"
    label = "World news (GDELT)"
    _base = "https://data.gdeltproject.org/gdeltv3/gal"
    # Files appear for the first few minutes of each quarter hour.
    _minutes = (1, 2, 3, 4)
    _batch = timedelta(hours=6)
    _delay = timedelta(hours=1)

    def __init__(
        self,
        client: httpx.Client | None = None,
        now: Callable[[], datetime] = lambda: datetime.now(UTC),
    ) -> None:
        self._client = client or httpx.Client(timeout=30)
        self._now = now

    def read(self, since: datetime, watchlist: Watchlist) -> NewsBatch:
        latest = _quarter(self._now() - self._delay)
        start = _quarter(since)
        end = min(start + self._batch, latest)
        if end <= start:
            return NewsBatch([], since, since, False)
        times = [
            start + timedelta(minutes=quarter * 15 + minute)
            for quarter in range((end - start) // timedelta(minutes=15))
            for minute in self._minutes
        ]
        matches: dict[tuple[str, str], Match] = {}
        with ThreadPoolExecutor(4) as pool:
            for content in pool.map(self._file, times):
                for match in _gdelt_matches(content, watchlist):
                    # Papers of one group carry the same article.
                    matches.setdefault((match.company, match.article.title.lower()), match)
        return NewsBatch(list(matches.values()), since, end, end < latest)

    def _file(self, time: datetime) -> bytes:
        try:
            response = self._client.get(f"{self._base}/{time:%Y%m%d%H%M}00.gal.json.gz")
        except httpx.HTTPError as error:
            raise SourceUnavailable(f"Could not reach GDELT ({type(error).__name__})") from error
        if response.status_code == 404:
            return b""  # Most minutes have no file.
        if not response.is_success:
            raise SourceUnavailable(f"GDELT answered with HTTP {response.status_code}")
        try:
            return gzip.decompress(response.content)
        except (OSError, EOFError) as error:
            raise SourceUnavailable("GDELT returned an unreadable file") from error


def _quarter(time: datetime) -> datetime:
    return time.replace(minute=time.minute // 15 * 15, second=0, microsecond=0)


def _gdelt_matches(content: bytes, watchlist: Watchlist) -> Iterable[Match]:
    for line in content.splitlines():
        if b'"en"' not in line:
            continue  # Most articles are in other languages, and parsing them is slow.
        try:
            item = json.loads(line)
        except ValueError:
            continue
        title, url = (item.get("title") or "").strip(), item.get("url") or ""
        if item.get("lang") != "en" or not title or not url.startswith(("http://", "https://")):
            continue
        summary = (item.get("desc") or "").strip()
        domain = item.get("domain") or ""
        for company in watchlist.find(f"{title}\n{summary}", domain):
            yield Match(
                company,
                Evidence(
                    kind=EvidenceKind.NEWS,
                    url=url,
                    title=title,
                    publisher=item.get("outletName") or domain,
                    # GDELT gives when it saw the article, not when it was published.
                    seen_on=parse_date(item.get("date")),
                    excerpt=summary[:MAX_EXCERPT] or title,
                ),
            )


class Feed:
    """A publication's own RSS or Atom feed. States real publication dates."""

    def __init__(
        self, name: str, label: str, url: str, fetcher: PublicWebFetcher, max_pages: int = 1
    ) -> None:
        self.name = name
        self.label = label
        self._url = url
        self._fetcher = fetcher
        # Some feeds have older pages, which fill in the time before the first read.
        self._max_pages = max_pages

    def read(self, since: datetime, watchlist: Watchlist) -> NewsBatch:
        started = datetime.now(UTC)
        matches: list[Match] = []
        reached = started
        for page in range(1, self._max_pages + 1):
            entries = self._entries(page)
            for entry in entries:
                for company in watchlist.find(f"{entry.title}\n{entry.text}", self._domain):
                    matches.append(Match(company, self._evidence(entry)))
            oldest = min((e.published for e in entries if e.published), default=None)
            if oldest is None:
                break
            reached = max(min(reached, oldest), since)
            if oldest < since:
                break
        return NewsBatch(matches, reached, started, False)

    @property
    def _domain(self) -> str:
        return httpx.URL(self._url).host

    def _entries(self, page: int) -> "list[Entry]":
        response = self._fetcher.get(self._url if page == 1 else f"{self._url}?paged={page}")
        if page > 1 and response.status_code == 404:
            return []  # Past the last page.
        if not response.is_success:
            raise SourceUnavailable(f"The feed answered with HTTP {response.status_code}")
        entries = parse_feed(response.content)
        if not entries and page == 1:
            raise SourceUnavailable("The feed returned an unexpected format")
        return entries

    def _evidence(self, entry: "Entry") -> Evidence:
        return Evidence(
            kind=EvidenceKind.NEWS,
            url=entry.url,
            title=entry.title,
            publisher=self.label,
            published_on=entry.published.date() if entry.published else None,
            excerpt=entry.text or entry.title,
        )


class Entry(NamedTuple):
    url: str
    title: str
    text: str
    published: datetime | None


def parse_feed(content: bytes) -> list[Entry]:
    entries = []
    for item in BeautifulSoup(content, "xml").find_all(["item", "entry"]):
        title = _text(item, "title")
        link = item.find("link", rel="alternate") or item.find("link")
        url = str(link.get("href") or link.get_text(strip=True)) if isinstance(link, Tag) else ""
        if not title or not url.startswith(("http://", "https://")):
            continue
        body = max(
            (_text(item, tag) for tag in ("content:encoded", "content", "description")), key=len
        )
        entries.append(Entry(url, title, body, _date(item)))
    return entries


def _text(item: Tag, tag: str) -> str:
    """Feeds carry HTML inside their XML."""
    found = item.find(tag, recursive=False)
    if found is None:
        return ""
    page = BeautifulSoup(found.get_text(), "html.parser")
    return "\n".join(line for part in page.get_text("\n").split("\n") if (line := part.strip()))


def _date(item: Tag) -> datetime | None:
    # An Atom entry's "updated" can be a later edit, so "published" comes first.
    for tag in ("pubDate", "published", "updated"):
        value = item.find(tag, recursive=False)
        if value is None:
            continue
        text = value.get_text(strip=True)
        try:
            parsed = (
                parsedate_to_datetime(text) if tag == "pubDate" else datetime.fromisoformat(text)
            )
        except ValueError:
            continue
        return parsed if parsed.tzinfo else parsed.replace(tzinfo=UTC)
    return None


def complete(article: Evidence, company_name: str, fetcher: PublicWebFetcher) -> Evidence:
    """Keep the sentences that name the company, opening the article for them if it is allowed."""
    text, published = article.excerpt, article.published_on
    if published is None:
        try:
            response = fetcher.get(article.url)
            if response.is_success and "html" in response.headers.get("content-type", ""):
                page = BeautifulSoup(response.content, "html.parser")
                published = _plausible(published_date(page), article.seen_on)
                paragraphs = [p.get_text(" ", strip=True) for p in page.find_all("p")]
                text = "\n".join([text, *paragraphs])
        except SourceUnavailable:
            pass  # The headline and summary are still worth keeping.
    sentences = [
        sentence
        for line in text.split("\n")
        for sentence in re.split(r"(?<=[.!?])\s+", line)
        if names_company(sentence, company_name)
    ]
    excerpt = " ".join(dict.fromkeys(sentences)) or article.excerpt
    return article.model_copy(update={"published_on": published, "excerpt": excerpt[:MAX_EXCERPT]})


def _plausible(published: date | None, seen: date | None) -> date | None:
    """Pages sometimes state today's date, or a template's. It cannot be after we saw it."""
    if published and seen and published > seen + timedelta(days=1):
        return None
    return published


def news_sources() -> list[NewsSource]:
    fetcher = PublicWebFetcher()
    return [
        Feed(
            "insurance_business",
            "Insurance Business Canada",
            "https://www.insurancebusinessmag.com/ca/rss/",
            fetcher,
        ),
        Feed("remi", "REMI Network", "https://www.reminetwork.com/feed/", fetcher, max_pages=15),
        Feed("betakit", "BetaKit", "https://betakit.com/feed/", fetcher, max_pages=15),
        Feed(
            "newswire",
            "Cision Canada press releases",
            "https://www.newswire.ca/rss/news-releases-list.rss",
            fetcher,
        ),
        Feed(
            "globenewswire",
            "GlobeNewswire Canada press releases",
            "https://www.globenewswire.com/RssFeed/country/Canada",
            fetcher,
        ),
        GdeltNews(),
    ]
