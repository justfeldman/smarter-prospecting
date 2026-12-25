"""Reads the pages of a company's website that may state who owns it.

Unlike the general website collector it keeps headings, footers and short lines, because
"A division of ..." is usually written there.
"""

import re

import httpx
from bs4 import BeautifulSoup

from smarter_research.collectors.base import NotApplicable, SourceUnavailable
from smarter_research.collectors.website import _links, _meta, _path_words, published_date
from smarter_research.http import PublicWebFetcher
from smarter_research.schema import Evidence, EvidenceKind, Subject

MAX_ABOUT_PAGES = 5
MAX_ARTICLES = 3
MAX_TEXT = 40_000

# In the order they are worth reading.
ABOUT_LINKS = [
    re.compile(pattern, re.I)
    for pattern in (
        r"\b(ownership|parent company|corporate (profile|structure|information))\b",
        r"\b(about|who we are|our (story|company|history))\b",
        r"\b(leadership|management team|executive|our team|our people|history)\b",
        r"\b(team|company|people|investors?)\b",
    )
]
ARTICLE_LINK = re.compile(r"\b(acqui\w+|merger|merges|joins|new owner\w*)\b", re.I)
BLOCKS = (
    "address article aside blockquote br dd div dt figcaption footer h1 h2 h3 h4 h5 h6 header li "
    "main p section td th tr ul"
).split()


class OwnershipPagesCollector:
    name = "ownership_pages"
    label = "Company website"

    def __init__(self, fetcher: PublicWebFetcher) -> None:
        self._fetcher = fetcher

    def is_configured(self) -> bool:
        return True

    def collect(self, subject: Subject) -> list[Evidence]:
        if not subject.website:
            raise NotApplicable("No website is recorded for this company")
        website = subject.website if "://" in subject.website else f"https://{subject.website}"
        home_url, home = self._load(website)
        pages = {home_url: home}

        links = [(u, f"{text} {_path_words(u)}") for u, text in _links(home, home_url)]
        about = [u for pattern in ABOUT_LINKS for u, words in links if pattern.search(words)]
        articles = [u for u, words in links if ARTICLE_LINK.search(words)]
        chosen = list(dict.fromkeys(about))[:MAX_ABOUT_PAGES] + articles[:MAX_ARTICLES]
        for link in dict.fromkeys(chosen):
            try:
                url, page = self._load(link)
            except SourceUnavailable:
                continue  # One missing page does not fail the source.
            pages.setdefault(url, page)

        found = (_to_evidence(url, page, subject) for url, page in pages.items())
        evidence = [item for item in found if item]
        if not evidence:
            # A page drawn entirely by scripts was not read, so it did not say nothing.
            raise SourceUnavailable("The website has no text that can be read without a browser")
        return evidence

    def _load(self, url: str) -> tuple[str, BeautifulSoup]:
        response = self._fetcher.get(url)
        if not response.is_success:
            raise SourceUnavailable(f"The website answered with HTTP {response.status_code}")
        if "html" not in response.headers.get("content-type", ""):
            raise SourceUnavailable("The website did not return a web page")
        return str(response.url), BeautifulSoup(response.content, "html.parser")


def _to_evidence(url: str, page: BeautifulSoup, subject: Subject) -> Evidence | None:
    published = published_date(page)
    title = _meta(page, "og:title") or (page.title.get_text(strip=True) if page.title else "")
    description = _meta(page, "description") or ""
    text = "\n".join(dict.fromkeys(line for line in [description, *_lines(page)] if line))
    if len(text) < 40:
        return None
    return Evidence(
        kind=EvidenceKind.COMPANY_WEBSITE,
        url=url,
        title=title or httpx.URL(url).host,
        publisher=subject.name,
        published_on=published,
        excerpt=text[:MAX_TEXT],
    )


def _lines(page: BeautifulSoup) -> list[str]:
    """Visible text, one line per block. Links and bold words stay inside their sentence."""
    for element in page(["script", "style", "nav", "form", "noscript", "svg", "title"]):
        element.decompose()
    for text in page.find_all(string=True):
        text.replace_with(re.sub(r"\s+", " ", text))
    for block in page(BLOCKS):
        block.insert_before("\n")
        block.insert_after("\n")
    return [" ".join(line.split()) for line in page.get_text().split("\n")]
