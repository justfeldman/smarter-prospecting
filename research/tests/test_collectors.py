from collections.abc import Callable
from datetime import UTC, date, datetime, timedelta

import httpx
import pytest
from smarter_research.collectors.base import NotApplicable, NotConfigured, SourceUnavailable
from smarter_research.collectors.edgar import EdgarCollector
from smarter_research.collectors.gdelt import GdeltCollector
from smarter_research.collectors.gleif import GleifCollector
from smarter_research.collectors.ownership_pages import OwnershipPagesCollector
from smarter_research.collectors.sample import SampleCollector
from smarter_research.collectors.search import BraveSearch, SearchCollector
from smarter_research.collectors.website import WebsiteCollector
from smarter_research.directories import mississauga
from smarter_research.engine import collectors_for, run
from smarter_research.http import BlockedUrl, PublicWebFetcher
from smarter_research.names import mentions
from smarter_research.schema import (
    CorporateRecord,
    Evidence,
    SourceFinished,
    SourceStatus,
    Subject,
)

Handler = Callable[[httpx.Request], httpx.Response]
SUBJECT = Subject(slug="acme", name="Acme Widgets, Inc.", website="acme.example")


@pytest.fixture(autouse=True)
def no_proxy(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("urllib.request.getproxies", dict)


def fetcher(handler: Handler, address: str = "93.184.216.34") -> PublicWebFetcher:
    client = httpx.Client(transport=httpx.MockTransport(handler))
    return PublicWebFetcher(client, lambda host: [address], min_interval_seconds=0)


def site(pages: dict[str, str], robots: str | None = None) -> Handler:
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/robots.txt":
            return httpx.Response(200, text=robots) if robots else httpx.Response(404)
        if request.url.path in pages:
            return httpx.Response(200, html=pages[request.url.path])
        return httpx.Response(404)

    return handler


HOME = """<title>Acme</title><meta name="description"
  content="Acme Widgets makes industrial widgets for manufacturers.">
  <a href="/newsroom">Newsroom</a> <a href="https://elsewhere.example/news">News</a>"""
NEWSROOM = """<a href="/2026/plant">Acme Widgets opens new facility in Ohio</a>
  <p>All of the latest announcements from Acme Widgets.</p>"""
ARTICLE = """<title>Acme Widgets opens new facility in Ohio</title>
  <meta property="article:published_time" content="2026-05-04T09:00:00Z">
  <p>Acme Widgets today opened a new facility in Ohio, its third.</p>"""
PAGES = {"/": HOME, "/newsroom": NEWSROOM, "/2026/plant": ARTICLE}


def test_website_follows_news_and_keeps_stated_dates() -> None:
    found = {e.url: e for e in WebsiteCollector(fetcher(site(PAGES))).collect(SUBJECT)}
    assert set(found) == {f"https://acme.example{p}" for p in ("", "/newsroom", "/2026/plant")}
    assert found["https://acme.example/2026/plant"].published_on == date(2026, 5, 4)
    assert found["https://acme.example"].published_on is None


def test_website_respects_robots() -> None:
    blocked = fetcher(site(PAGES, "User-agent: *\nDisallow: /"))
    with pytest.raises(SourceUnavailable, match="robots.txt"):
        WebsiteCollector(blocked).collect(SUBJECT)


@pytest.mark.parametrize(
    "url",
    [
        "http://127.0.0.1/",
        "http://169.254.169.254/latest",
        "http://[::1]/",
        "http://localhost/",
        "https://db.internal/",
        "https://acme.example:5432/",
        "file:///etc/passwd",
        "https://user:pass@acme.example/",
    ],
)
def test_private_addresses_are_blocked(url: str) -> None:
    with pytest.raises(BlockedUrl):
        fetcher(lambda _: pytest.fail("must not connect")).get(url)


def test_names_and_redirects_to_private_addresses_are_blocked() -> None:
    with pytest.raises(BlockedUrl):
        fetcher(lambda _: pytest.fail("must not connect"), "10.0.0.5").get("https://acme.example")

    def redirecting(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/robots.txt":
            return httpx.Response(404)
        return httpx.Response(302, headers={"location": "http://127.0.0.1/admin"})

    with pytest.raises(BlockedUrl):
        fetcher(redirecting).get("https://acme.example")


def test_connects_to_the_checked_address() -> None:
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return httpx.Response(404)

    fetcher(handler).get("https://acme.example/")
    assert {r.url.host for r in seen} == {"93.184.216.34"}
    assert {r.headers["host"] for r in seen} == {"acme.example"}
    assert {r.extensions["sni_hostname"] for r in seen} == {"acme.example"}


def test_oversized_pages_are_refused() -> None:
    with pytest.raises(SourceUnavailable, match="too large"):
        fetcher(site({"/": "x" * 2_100_000})).get("https://acme.example/")


def edgar(request: httpx.Request) -> httpx.Response:
    path = request.url.path
    recent = (datetime.now(UTC).date() - timedelta(days=30)).isoformat()
    if path == "/robots.txt":
        return httpx.Response(404)
    if path == "/files/company_tickers.json":
        return httpx.Response(
            200, json={"0": {"cik_str": 42, "ticker": "ACME", "title": "ACME WIDGETS INC"}}
        )
    assert path == "/submissions/CIK0000000042.json"
    filings = {
        "form": ["8-K", "10-Q", "8-K", "8-K"],
        "filingDate": [recent, recent, recent, "2001-01-01"],
        "accessionNumber": ["0001-26-1", "0001-26-2", "0001-26-3", "0001-01-1"],
        "primaryDocument": ["a.htm", "b.htm", "c.htm", "d.htm"],
        "items": ["2.01,9.01", "", "9.01", "2.01"],
    }
    return httpx.Response(200, json={"name": "ACME WIDGETS INC", "filings": {"recent": filings}})


def test_edgar_keeps_recent_relevant_filings() -> None:
    (filing,) = EdgarCollector(fetcher(edgar)).collect(SUBJECT)
    assert filing.url == "https://www.sec.gov/Archives/edgar/data/42/0001261/a.htm"
    assert filing.source_codes == ["8-K:2.01"]


def test_edgar_does_not_accept_a_similar_name() -> None:
    other = Subject(slug="x", name="Acme Widgets Europe")
    with pytest.raises(NotApplicable):
        EdgarCollector(fetcher(edgar)).collect(other)


def brave(handler: Handler, key: str | None = "key") -> SearchCollector:
    client = httpx.Client(transport=httpx.MockTransport(handler))
    return SearchCollector(BraveSearch(key, client))


def test_search_drops_results_about_other_companies() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        assert request.headers["X-Subscription-Token"] == "key"
        results = [
            {
                "url": "https://news.example/1",
                "title": "<strong>Acme Widgets</strong> acquires Bolt",
                "description": "A deal.",
                "page_age": "2026-03-02T10:00:00",
            },
            {"url": "https://news.example/2", "title": "Zenith acquires Bolt"},
            {"url": "javascript:alert(1)", "title": "Acme Widgets"},
        ]
        return httpx.Response(200, json={"results": results, "web": {"results": results}})

    (result,) = brave(handler).collect(SUBJECT)
    assert result.title == "Acme Widgets acquires Bolt"
    assert result.published_on == date(2026, 3, 2)


def test_search_reports_missing_and_rejected_keys() -> None:
    with pytest.raises(NotConfigured):
        brave(lambda _: pytest.fail("must not connect"), key=None).collect(SUBJECT)
    with pytest.raises(SourceUnavailable, match="rejected the API key"):
        brave(lambda _: httpx.Response(401)).collect(SUBJECT)
    invalid = {"error": {"code": "SUBSCRIPTION_TOKEN_INVALID"}}
    with pytest.raises(SourceUnavailable, match="rejected the API key"):
        brave(lambda _: httpx.Response(422, json=invalid)).collect(SUBJECT)


def test_name_matching() -> None:
    assert mentions("Acme Widgets' profit rises", "Acme Widgets, Inc.")
    assert mentions("ACME WIDGETS buys rival", "Acme Widgets, Inc.")
    assert not mentions("Acme Foods buys rival", "Acme Widgets, Inc.")


def test_sample_companies_never_use_the_network() -> None:
    subject = Subject(slug="halvorsen-cold-chain", name="Halvorsen Cold Chain", is_sample=True)
    (collector,) = collectors_for(subject)
    assert isinstance(collector, SampleCollector)
    assert len(collector.collect(subject)) == 4
    assert collector.collect(Subject(slug="meridell-foods", name="Meridell Foods")) == []


def test_one_failing_source_does_not_stop_the_others() -> None:
    class Stub:
        label = "Stub"

        def __init__(self, name: str, error: Exception | None) -> None:
            self.name, self.error = name, error

        def is_configured(self) -> bool:
            return True

        def collect(self, subject: Subject) -> list[Evidence]:
            if self.error:
                raise self.error
            return []

    stubs = [
        Stub("a", RuntimeError("secret detail")),
        Stub("b", SourceUnavailable("down")),
        Stub("c", NotConfigured("no key")),
        Stub("d", None),
    ]
    finished = [e for e in run(SUBJECT, stubs) if isinstance(e, SourceFinished)]
    assert [e.status for e in finished] == [
        SourceStatus.UNAVAILABLE,
        SourceStatus.UNAVAILABLE,
        SourceStatus.NOT_CONFIGURED,
        SourceStatus.EMPTY,
    ]
    assert "secret" not in finished[0].detail


def gdelt(articles: object, pages: dict[str, str]) -> GdeltCollector:
    def answer(request: httpx.Request) -> httpx.Response:
        assert '"Acme Widgets"' in request.url.params["query"]
        if isinstance(articles, str):
            return httpx.Response(200, text=articles)
        return httpx.Response(200, json=articles)

    client = httpx.Client(transport=httpx.MockTransport(answer))
    return GdeltCollector(fetcher(site(pages)), client)


def article(path: str, title: str) -> dict[str, str]:
    url = f"https://news.example{path}"
    return {"url": url, "title": title, "seendate": "20260506T101500Z", "domain": "news.example"}


def test_gdelt_reads_the_article_and_never_guesses_its_date() -> None:
    found = gdelt(
        {
            "articles": [
                article("/2026/plant", "Factory news"),
                article("/gone", "Acme Widgets wins contract"),
                article("/gone2", "Something else"),
            ]
        },
        PAGES,
    ).collect(SUBJECT)
    dated, headline_only = found
    assert dated.published_on == date(2026, 5, 4)
    assert "opened a new facility" in dated.excerpt
    assert (headline_only.published_on, headline_only.seen_on) == (None, date(2026, 5, 6))


def test_gdelt_problems_are_not_reported_as_nothing_found() -> None:
    assert gdelt({}, {}).collect(SUBJECT) == []
    with pytest.raises(NotApplicable):
        gdelt("The specified phrase is too short.", {}).collect(SUBJECT)
    with pytest.raises(SourceUnavailable):
        gdelt("Please limit requests", {}).collect(SUBJECT)


def test_directory_pages_are_read_and_locations_merged() -> None:
    def row(name: str, size: str, web: str | None = None) -> dict[str, object]:
        attributes = {
            "BusinessName": name,
            "EmplRange": size,
            "NAICSCode": 524210,
            "WebAddress": web,
            "StreetAddress": "1 MAIN ST",
        }
        return {"attributes": attributes}

    pages = [
        {"features": [row("Acme Ltd.", "5 to 9", "acme.example")], "exceededTransferLimit": True},
        {"features": [row("ACME", "1000 plus"), row("Bolt", "N/A")]},
    ]

    def answer(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json=pages[int(request.url.params["resultOffset"])])

    acme, bolt = mississauga.fetch(httpx.Client(transport=httpx.MockTransport(answer)))
    assert (acme.location_count, acme.min_employees, acme.website) == (2, 1000, "acme.example")
    assert (bolt.employee_range, bolt.min_employees) == (None, None)
    assert bolt.address == "1 Main St, Mississauga"
    failed = httpx.Client(transport=httpx.MockTransport(lambda _: httpx.Response(200, json={})))
    with pytest.raises(SourceUnavailable):
        mississauga.fetch(failed)


def test_gdelt_waits_and_retries_when_limited() -> None:
    answers = iter([httpx.Response(429), httpx.Response(200, json={})])
    client = httpx.Client(transport=httpx.MockTransport(lambda _: next(answers)))
    waits: list[float] = []
    assert GdeltCollector(fetcher(site({})), client, waits.append).collect(SUBJECT) == []
    assert len(waits) == 1


OWNER_HOME = """<title>Acme Widgets</title><a href="/about">About</a>
  <a href="/2024/deal">Osprey acquires Acme Widgets</a>
  <p>Acme <b>Widgets</b> makes <a href="/w">widgets</a> for many manufacturers.</p>
  <footer><div>A division of <a href="https://osprey.example">Osprey Holdings</a></div></footer>"""


def test_ownership_pages_keep_footers_and_whole_sentences() -> None:
    pages = {"/": OWNER_HOME, "/about": "<p>We are a widget maker with a long history here.</p>"}
    found = {e.url: e for e in OwnershipPagesCollector(fetcher(site(pages))).collect(SUBJECT)}
    assert set(found) == {"https://acme.example", "https://acme.example/about"}
    lines = found["https://acme.example"].excerpt.split("\n")
    assert "A division of Osprey Holdings" in lines
    assert "Acme Widgets makes widgets for many manufacturers." in lines


def test_a_page_drawn_by_scripts_was_not_read() -> None:
    with pytest.raises(SourceUnavailable, match="without a browser"):
        OwnershipPagesCollector(fetcher(site({"/": "<div id=root></div>"}))).collect(SUBJECT)


def test_ownership_pages_report_the_address_that_answered() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        host = request.headers["host"]
        if request.url.path == "/robots.txt":
            return httpx.Response(404)
        if host == "acme.example":
            return httpx.Response(301, headers={"location": "https://osprey.example/acme"})
        return httpx.Response(200, html="<p>Acme Widgets now works from the Osprey website.</p>")

    found = OwnershipPagesCollector(fetcher(handler)).collect(SUBJECT)
    assert [e.url for e in found] == ["https://osprey.example/acme"]


def register(*entities: tuple[str, str, str]) -> Handler:
    """Entities as (id, name, status). E1 has a parent; the others say why not."""

    def entity(lei: str, name: str, status: str = "ACTIVE") -> dict[str, object]:
        kind = "lei-record" if lei == "E1" else "reporting-exception"
        links = {kind: f"https://api.gleif.org/{lei}/parent"}
        return {
            "id": lei,
            "attributes": {
                "entity": {
                    "legalName": {"name": name},
                    "legalAddress": {"city": "Dayton", "country": "US"},
                    "status": status,
                }
            },
            "relationships": {"direct-parent": {"links": links}},
        }

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/robots.txt":
            return httpx.Response(404)
        if request.url.path == "/E1/parent":
            return httpx.Response(200, json={"data": entity("P1", "Osprey Holdings plc")})
        if request.url.path.endswith("/parent"):
            return httpx.Response(200, json={"data": {"attributes": {"reason": "NON_PUBLIC"}}})
        assert request.url.params["filter[entity.legalName]"] == "Acme Widgets"
        return httpx.Response(200, json={"data": [entity(*e) for e in entities]})

    return handler


def test_register_reports_parents_and_reasons_for_exact_names_only() -> None:
    found = GleifCollector(
        fetcher(
            register(
                ("E1", "ACME WIDGETS INC.", "ACTIVE"),
                ("E2", "Acme Widgets Ltd", "ACTIVE"),
                ("E3", "Acme Widgets Fund LP", "ACTIVE"),
                ("E4", "Acme Widgets", "INACTIVE"),
            )
        )
    ).collect(SUBJECT)
    assert all(isinstance(e, CorporateRecord) for e in found)
    first, second = found
    assert isinstance(first, CorporateRecord) and isinstance(second, CorporateRecord)
    assert first.parent_name == "Osprey Holdings plc"
    assert first.url.endswith("/E1")
    assert (second.parent_name, second.no_parent_code) == (None, "NON_PUBLIC")
    assert "not public" in second.excerpt


def test_gdelt_is_left_alone_after_refusing() -> None:
    calls = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(request)
        return httpx.Response(429)

    client = httpx.Client(transport=httpx.MockTransport(handler))
    collector = GdeltCollector(fetcher(handler), client, sleep=lambda _: None)
    for _ in range(3):
        with pytest.raises(SourceUnavailable, match="limiting|not answering"):
            collector.collect(SUBJECT)
    assert len(calls) == 3  # One search and its retries, not three.
