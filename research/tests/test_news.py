"""All companies here are fictional."""

import gzip
import json
from datetime import UTC, date, datetime, timedelta

import httpx
import pytest
from smarter_research.collectors.base import SourceUnavailable
from smarter_research.http import PublicWebFetcher
from smarter_research.news.sources import Feed, GdeltNews, complete, parse_feed
from smarter_research.news.watchlist import Company, Watchlist
from smarter_research.schema import Evidence, EvidenceKind

ADDRESS = "1 Main St, Mississauga, L5T 1A1"
NAMES = {
    "tamarind": "Tamarind Ridge Insurance Brokers Ltd.",
    "summit": "Summit Inc.",
    "coined": "PointFour",
    "initials": "R & R Enterprises",
    "birch": "Birch Insurance",
    "arm": "Osprey Risk Canada",
    "plain": "Harbour Square",
    "phrase": "Value Added Systems",
    "generic": "Property Management Services",
}
WATCH = Watchlist(Company(key, name, ADDRESS) for key, name in NAMES.items())
NOW = datetime(2026, 5, 6, 12, 10, tzinfo=UTC)


@pytest.fixture(autouse=True)
def no_proxy(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("urllib.request.getproxies", dict)


@pytest.mark.parametrize(
    ("text", "domain", "expected"),
    [
        ("Tamarind Ridge Insurance Brokers’ new office", "news.example", {"tamarind"}),
        ("Tamarind Ridge Insurance opens in Toronto", "news.example", {"tamarind"}),
        ("Tamarind Ridge Insurance Foundation's annual gala", "news.example.ca", set()),
        ("A Value-Added Systems review in Canada", "news.example.ca", set()),
        ("Tamarind Ridge opens in Toronto", "news.example", set()),
        ("Birch Insurance hires in Ontario", "news.example", {"birch"}),
        ("Birch Insurance hires", "news.example.ca", {"birch"}),
        # Another Birch Insurance, somewhere else.
        ("Birch Insurance hires in Ohio", "news.example", set()),
        ("Low birch insurance costs in Ontario", "news.example", set()),
        # Ordinary words need the company's own town, even in Canadian news.
        ("Summit on trade opens in Toronto", "news.example.ca", set()),
        ("Summit of Mississauga wins award", "news.example", {"summit"}),
        ("R and R Enterprises of Canada", "news.example.ca", set()),
        ("R&R Enterprises of Mississauga", "news.example", {"initials"}),
        # The parent's news is not its Canadian arm's.
        ("Osprey Risk grows in Canada", "news.example", set()),
        ("Harbour Square reports on Canada", "news.example.ca", set()),
        ("Harbour Square of Toronto", "news.example", {"plain"}),
        ("PointFour raises $5 million", "news.example", {"coined"}),
        ("Property Management Services in Mississauga", "news.example", set()),
    ],
)
def test_who_an_article_may_be_about(text: str, domain: str, expected: set[str]) -> None:
    assert WATCH.find(text, domain) == expected


def gdelt(files: dict[str, list[dict[str, str]]], status: int = 404) -> GdeltNews:
    def answer(request: httpx.Request) -> httpx.Response:
        name = request.url.path.split("/")[-1].removesuffix(".gal.json.gz")
        if name in files:
            lines = "\n".join(json.dumps(item) for item in files[name])
            return httpx.Response(200, content=gzip.compress(lines.encode()))
        return httpx.Response(status)

    return GdeltNews(httpx.Client(transport=httpx.MockTransport(answer)), lambda: NOW)


def item(title: str, url: str = "https://news.example/1", lang: str = "en") -> dict[str, str]:
    return {
        "title": title,
        "url": url,
        "lang": lang,
        "domain": "news.example",
        "outletName": "Example News",
        "date": "2026-05-06T10:16:00.000Z",
        "desc": "",
    }


DEAL = "Tamarind Ridge Insurance Brokers acquires a rival"


def test_gdelt_files_are_read_in_order_and_copies_kept_once() -> None:
    source = gdelt(
        {
            "20260506101600": [item(DEAL), item(DEAL, "https://copy.example/1"), item("Other")],
            "20260506104700": [item(DEAL, "https://news.example/fr", lang="fr")],
        }
    )
    batch = source.read(NOW - timedelta(hours=2), WATCH)
    [match] = batch.matches
    assert (match.company, match.article.publisher) == ("tamarind", "Example News")
    # When GDELT saw it is not when it was published.
    assert (match.article.published_on, match.article.seen_on) == (None, date(2026, 5, 6))
    assert batch.read_until == datetime(2026, 5, 6, 11, 0, tzinfo=UTC)
    assert not batch.is_behind
    assert gdelt({}).read(NOW - timedelta(days=2), WATCH).is_behind


def test_a_gdelt_problem_stops_the_read() -> None:
    with pytest.raises(SourceUnavailable):
        gdelt({}, status=503).read(NOW - timedelta(hours=2), WATCH)


RSS = """<?xml version="1.0"?>
<rss xmlns:content="http://purl.org/rss/1.0/modules/content/"><channel><title>Trade News</title>
<item><title>Rival sold</title><link>https://trade.example/a</link>
<pubDate>Tue, 05 May 2026 14:10:23 +0000</pubDate><description>Short.</description>
<content:encoded><![CDATA[<p>A <b>rival</b> was sold.</p>
<p>Tamarind Ridge Insurance Brokers acquired it. Terms were not given.</p>]]></content:encoded>
</item></channel></rss>"""
ATOM = """<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Birch</title>
<link rel="alternate" href="https://trade.example/b"/><updated>2026-05-04T09:00:00Z</updated>
<content type="html">&lt;p&gt;Hello&lt;/p&gt;</content></entry>
<entry><title>No link</title></entry></feed>"""


def fetcher(pages: dict[str, str]) -> PublicWebFetcher:
    def answer(request: httpx.Request) -> httpx.Response:
        path = request.url.raw_path.decode()
        if path in pages:
            kind = "text/html" if "<p>" in pages[path] and "<rss" not in pages[path] else "text/xml"
            return httpx.Response(200, text=pages[path], headers={"content-type": kind})
        return httpx.Response(404)

    client = httpx.Client(transport=httpx.MockTransport(answer))
    return PublicWebFetcher(client, lambda host: ["93.184.216.34"], min_interval_seconds=0)


def test_feeds_give_text_and_stated_dates() -> None:
    [entry] = parse_feed(RSS.encode())
    assert entry.published == datetime(2026, 5, 5, 14, 10, 23, tzinfo=UTC)
    assert "Tamarind Ridge Insurance Brokers acquired it." in entry.text
    [atom] = parse_feed(ATOM.encode())
    assert (atom.url, atom.text) == ("https://trade.example/b", "Hello")


def test_a_feed_goes_back_as_far_as_it_can() -> None:
    older = RSS.replace("05 May", "03 May").replace("/a<", "/older<")
    pages = {"/feed/": RSS, "/feed/?paged=2": older}
    feed = Feed("trade", "Trade", "https://trade.example/feed/", fetcher(pages), max_pages=5)
    batch = feed.read(datetime(2026, 4, 1, tzinfo=UTC), WATCH)
    assert [m.article.url for m in batch.matches] == [
        "https://trade.example/a",
        "https://trade.example/older",
    ]
    # It claims only what it reached, not the month it was asked for.
    assert batch.read_from == datetime(2026, 5, 3, 14, 10, 23, tzinfo=UTC)
    kept = complete(batch.matches[0].article, NAMES["tamarind"], fetcher({}))
    assert kept.excerpt == "Tamarind Ridge Insurance Brokers acquired it."


def test_a_page_that_is_not_a_feed_is_a_problem_not_silence() -> None:
    feed = Feed("trade", "Trade", "https://trade.example/feed/", fetcher({"/feed/": "<p>Hi</p>"}))
    with pytest.raises(SourceUnavailable):
        feed.read(NOW, WATCH)


def test_articles_are_opened_for_their_own_date() -> None:
    seen = Evidence(
        kind=EvidenceKind.NEWS,
        url="https://news.example/1",
        title=DEAL,
        publisher="Example",
        seen_on=date(2026, 5, 6),
        excerpt=DEAL,
    )
    page = '<meta property="article:published_time" content="{}"><p>Unrelated words.</p>'
    dated = complete(seen, NAMES["tamarind"], fetcher({"/1": page.format("2026-05-04")}))
    assert (dated.published_on, dated.excerpt) == (date(2026, 5, 4), DEAL)
    # A date after we saw it is a template's, and a page we may not read has none.
    wrong = complete(seen, NAMES["tamarind"], fetcher({"/1": page.format("2026-06-04")}))
    assert wrong.published_on is None
    assert complete(seen, NAMES["tamarind"], fetcher({})).published_on is None
