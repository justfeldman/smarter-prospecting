"""Reads a few pages of the company's own website."""

import json
import re
from collections.abc import Iterator
from datetime import date
from urllib.parse import urldefrag, urljoin

import httpx
from bs4 import BeautifulSoup

from smarter_research.collectors.base import NotApplicable, SourceUnavailable
from smarter_research.http import PublicWebFetcher
from smarter_research.schema import Evidence, EvidenceKind, Subject

MAX_SECTION_PAGES = 4
MAX_ARTICLES = 6
MIN_HEADLINE_LENGTH = 25
MAX_EXCERPT = 4_000

NEWS_LINK = re.compile(r"\b(news|newsroom|press|media|announcements?)\b", re.I)
ABOUT_LINK = re.compile(r"\b(about|company|investors?|locations?|leadership)\b", re.I)


class WebsiteCollector:
    name = "company_website"
    label = "Company website"

    def __init__(self, fetcher: PublicWebFetcher) -> None:
        self._fetcher = fetcher

    def is_configured(self) -> bool:
        return True

    def collect(self, subject: Subject) -> list[Evidence]:
        if not subject.website:
            raise NotApplicable("No website is recorded for this company")

        home_url = subject.website
        if "://" not in home_url:
            home_url = f"https://{home_url}"
        home = self._load(home_url)  # If the home page fails, the source is unavailable.
        pages = {home_url: home}

        links = list(_links(home, home_url))
        news = [u for u, text in links if NEWS_LINK.search(f"{text} {_path_words(u)}")]
        about = [u for u, text in links if ABOUT_LINK.search(f"{text} {_path_words(u)}")]
        sections = list(dict.fromkeys(news[:2] + about))[:MAX_SECTION_PAGES]
        articles: list[str] = []
        for url in sections:
            page = self._try_load(url, pages)
            if page and url in news:
                articles += [
                    u
                    for u, text in _links(page, url)
                    if len(text) >= MIN_HEADLINE_LENGTH and u not in sections
                ]
        for url in list(dict.fromkeys(articles))[:MAX_ARTICLES]:
            self._try_load(url, pages)

        found = (_to_evidence(url, page, subject) for url, page in pages.items())
        return [evidence for evidence in found if evidence]

    def _load(self, url: str) -> BeautifulSoup:
        response = self._fetcher.get(url)
        if not response.is_success:
            raise SourceUnavailable(f"The website answered with HTTP {response.status_code}")
        if "html" not in response.headers.get("content-type", ""):
            raise SourceUnavailable("The website did not return a web page")
        return BeautifulSoup(response.content, "html.parser")

    def _try_load(self, url: str, pages: dict[str, BeautifulSoup]) -> BeautifulSoup | None:
        """Load a secondary page. One missing page does not fail the source."""
        if url not in pages:
            try:
                pages[url] = self._load(url)
            except SourceUnavailable:
                return None
        return pages[url]


def _path_words(url: str) -> str:
    return re.sub(r"[-_/.]", " ", httpx.URL(url).path)


def _site(url: str) -> str:
    return httpx.URL(url).host.removeprefix("www.")


def _links(page: BeautifulSoup, base: str) -> Iterator[tuple[str, str]]:
    """Links to the same site, with their text."""
    for anchor in page.find_all("a", href=True):
        try:
            url = urldefrag(urljoin(base, str(anchor["href"]))).url
            host = _site(url)
        except (ValueError, httpx.InvalidURL):
            continue
        same_site = host == _site(base) or host.endswith("." + _site(base))
        if url.startswith(("http://", "https://")) and same_site and url != base:
            yield url, anchor.get_text(" ", strip=True)


def _to_evidence(url: str, page: BeautifulSoup, subject: Subject) -> Evidence | None:
    published = published_date(page)
    title = _meta(page, "og:title") or (page.title.get_text(strip=True) if page.title else "")
    description = _meta(page, "description") or _meta(page, "og:description") or ""
    for element in page(["script", "style", "nav", "header", "footer", "form", "noscript"]):
        element.decompose()
    paragraphs = [p.get_text(" ", strip=True) for p in page.find_all("p")]
    excerpt = "\n".join(
        dict.fromkeys(text for text in [description, *paragraphs] if len(text) >= 40)
    )
    if not excerpt:
        return None
    return Evidence(
        kind=EvidenceKind.COMPANY_WEBSITE,
        url=url,
        title=title or url,
        publisher=subject.name,
        published_on=published,
        excerpt=excerpt[:MAX_EXCERPT],
    )


def _meta(page: BeautifulSoup, name: str) -> str | None:
    tag = page.find("meta", attrs={"property": name}) or page.find("meta", attrs={"name": name})
    content = str(tag.get("content") or "").strip() if tag else ""
    return content or None


def published_date(page: BeautifulSoup) -> date | None:
    """The date the page itself states, from its metadata. Never inferred from the text."""
    stated = _meta(page, "article:published_time") or _meta(page, "datePublished")
    if parsed := parse_date(stated):
        return parsed
    for script in page.find_all("script", type="application/ld+json"):
        try:
            data = json.loads(script.get_text())
        except ValueError:
            continue
        nodes = data if isinstance(data, list) else [data]
        for node in nodes:
            if isinstance(node, dict):
                for item in [node, *_as_list(node.get("@graph"))]:
                    if isinstance(item, dict) and (parsed := parse_date(item.get("datePublished"))):
                        return parsed
    # A single <time> is the article's own date; several belong to a list of articles.
    times = {str(t["datetime"]) for t in page.find_all("time", datetime=True)}
    return parse_date(times.pop()) if len(times) == 1 else None


def _as_list(value: object) -> list[object]:
    return value if isinstance(value, list) else []


def parse_date(value: object) -> date | None:
    if not isinstance(value, str):
        return None
    try:
        return date.fromisoformat(value.strip()[:10])
    except ValueError:
        return None
