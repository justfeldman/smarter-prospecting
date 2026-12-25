"""Runs against a real PostgreSQL. Set TEST_DATABASE_URL to an empty scratch database."""

import json
import os
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from typing import Any

import psycopg
import pytest
from fastapi.testclient import TestClient
from smarter_ai.schema import Finding
from smarter_backend import repository as repo
from smarter_backend.api import app
from smarter_backend.migrate import migrate
from smarter_backend.worker import check_ownership_once, read_news_once, work_once
from smarter_research.collectors.base import SourceUnavailable
from smarter_research.directories.mississauga import DirectoryBusiness
from smarter_research.http import PublicWebFetcher
from smarter_research.names import core_name
from smarter_research.news.sources import Match, NewsBatch
from smarter_research.news.watchlist import Watchlist
from smarter_research.schema import Evidence, EvidenceKind, Subject

URL = os.environ.get("TEST_DATABASE_URL", "")
pytestmark = pytest.mark.skipif(not URL, reason="TEST_DATABASE_URL is not set")


@pytest.fixture
def api(monkeypatch: pytest.MonkeyPatch) -> Iterator[TestClient]:
    monkeypatch.setenv("DATABASE_URL", URL)
    monkeypatch.delenv("BRAVE_SEARCH_API_KEY", raising=False)
    migrate(URL)
    with psycopg.connect(URL) as conn:
        conn.execute(
            "TRUNCATE research_runs, businesses, directory_imports, prospects, "
            "public_companies, ownership_checks, ownership_corrections, news_sources, "
            "news_articles, news_findings CASCADE"
        )
        conn.execute("DELETE FROM companies WHERE NOT is_sample")
    with TestClient(app) as client:
        yield client


class DownCollector:
    name = "down"
    label = "Down"

    def is_configured(self) -> bool:
        return True

    def collect(self, subject: Subject) -> list[Evidence]:
        raise SourceUnavailable("Could not reach the source")


def test_sample_research_from_queue_to_findings(api: TestClient) -> None:
    started = api.post("/companies/halvorsen-cold-chain/research-runs")
    assert started.status_code == 202
    assert started.json()["status"] == "queued"
    assert work_once(URL) and not work_once(URL)

    run = api.get(f"/research-runs/{started.json()['id']}").json()
    assert run["status"] == "completed"
    assert run["sources"][0]["status"] == "collected"
    assert run["evidenceCount"] == 4
    assert {f["category"] for f in run["findings"]} == {"profile", "leadership", "expansion"}
    assert all(f["evidence"] and f["confidenceReason"] for f in run["findings"])
    expansion = next(f for f in run["findings"] if f["category"] == "expansion")
    assert expansion["publishedOn"] == "2026-12-17"
    assert len(expansion["evidence"]) == 2


def test_nothing_found_is_a_completed_run(api: TestClient) -> None:
    run_id = api.post("/companies/meridell-foods/research-runs").json()["id"]
    work_once(URL)
    run = api.get(f"/research-runs/{run_id}").json()
    assert (run["status"], run["findings"], run["error"]) == ("completed", [], None)


def test_no_readable_source_is_a_failed_run(api: TestClient) -> None:
    run_id = api.post("/companies/meridell-foods/research-runs").json()["id"]
    work_once(URL, collectors_for=lambda _: [DownCollector()])
    run = api.get(f"/research-runs/{run_id}").json()
    assert run["status"] == "failed"
    assert "nothing is known" in run["error"]
    assert run["sources"][0]["detail"] == "Could not reach the source"


def test_an_analyzer_crash_fails_the_run(api: TestClient) -> None:
    class Broken:
        name = "broken"

        def analyze(self, subject: Subject, evidence: list[Evidence]) -> list[Finding]:
            raise RuntimeError("secret detail")

    run_id = api.post("/companies/halvorsen-cold-chain/research-runs").json()["id"]
    work_once(URL, analyzer=Broken())
    run = api.get(f"/research-runs/{run_id}").json()
    assert run["status"] == "failed"
    assert "secret" not in run["error"]
    assert run["evidenceCount"] == 4  # Raw evidence survives a failed analysis.


def test_starting_twice_returns_the_active_run(api: TestClient) -> None:
    first, second = (api.post("/companies/meridell-foods/research-runs").json() for _ in range(2))
    assert first["id"] == second["id"]


def test_a_stalled_run_is_retried_then_given_up(api: TestClient) -> None:
    run_id = api.post("/companies/halvorsen-cold-chain/research-runs").json()["id"]
    with repo.connect(URL) as conn:
        conn.autocommit = True
        claims = []
        for _ in range(repo.MAX_ATTEMPTS):
            claim = repo.claim_run(conn)
            assert claim is not None
            claims.append(claim)
            assert repo.claim_run(conn) is None  # Not while the heartbeat is fresh.
            conn.execute("UPDATE research_runs SET heartbeat_at = now() - interval '5 minutes'")
        # The first worker comes back to life and must not write to a run it has lost.
        with pytest.raises(repo.LostRun):
            repo.ClaimedRun(conn, claims[0][0], claims[0][1]).complete([])
        assert repo.claim_run(conn) is None
    assert api.get(f"/research-runs/{run_id}").json()["status"] == "failed"


def test_add_a_company(api: TestClient) -> None:
    added = api.post("/companies", json={"name": " Acme Widgets ", "website": "acme.example"})
    assert added.status_code == 201
    assert added.json()["slug"] == "acme-widgets"
    assert added.json()["website"] == "https://acme.example"
    assert [c["slug"] for c in api.get("/prospects").json()] == ["acme-widgets"]
    assert api.post("/companies", json={"name": "ACME widgets"}).status_code == 409
    for bad in ({"name": ""}, {"name": "Ok Co", "website": "javascript:alert(1)"}):
        assert api.post("/companies", json=bad).status_code == 422
    assert api.post("/companies/nope/research-runs").status_code == 404


def test_events_end_with_the_finished_run(api: TestClient) -> None:
    run_id = api.post("/companies/halvorsen-cold-chain/research-runs").json()["id"]
    work_once(URL)
    response = api.get(f"/research-runs/{run_id}/events")
    assert response.headers["content-type"].startswith("text/event-stream")
    last = response.text.strip().split("\n\n")[-1].removeprefix("data: ")
    assert json.loads(last)["status"] == "completed"


def test_search_is_reported_as_not_configured(api: TestClient) -> None:
    configured = {p["name"]: p["configured"] for p in api.get("/providers").json()}
    assert configured == {
        "company_website": True,
        "news": True,
        "web_search": False,
        "sec_edgar": True,
    }


def listing(name: str, code: int = 524210, size: int | None = 5) -> DirectoryBusiness:
    return DirectoryBusiness(
        match_key=core_name(name),
        naics_code=code,
        name=name,
        naics_description="Insurance agencies",
        employee_range=None if size is None else f"{size} to 99",
        min_employees=size,
        address="1 Main St, Mississauga",
        phone=None,
        website="acme.example",
    )


def load(*found: DirectoryBusiness) -> None:
    with repo.connect(URL) as conn:
        repo.save_directory(conn, "Test directory", list(found))


def leads(api: TestClient) -> dict[str, dict[str, Any]]:
    found = api.get("/verticals/insurance-brokerages/leads").json()
    return {lead["name"]: lead for lead in found}


def vertical(api: TestClient) -> dict[str, Any]:
    return next(v for v in api.get("/verticals").json() if v["slug"] == "insurance-brokerages")


def test_leads_follow_the_vertical_and_the_latest_directory(api: TestClient) -> None:
    load(listing("Acme Brokers"), listing("Gone Brokers", size=20), listing("A Cafe", code=722511))
    assert list(leads(api)) == ["Gone Brokers", "Acme Brokers"]  # Largest first.
    assert vertical(api)["newThisWeek"] == 0  # The first load is not news.
    load(listing("Acme Brokers"), listing("Fresh Brokers"))
    assert {name: lead["isNew"] for name, lead in leads(api).items()} == {
        "Acme Brokers": False,
        "Fresh Brokers": True,
    }
    assert (vertical(api)["leadCount"], vertical(api)["newThisWeek"]) == (2, 1)
    assert api.get("/verticals/nope/leads").status_code == 404


def test_pursuing_a_lead_creates_one_prospect(api: TestClient) -> None:
    load(listing("Acme Brokers"))
    path = f"/verticals/insurance-brokerages/leads/{leads(api)['Acme Brokers']['id']}"
    assert api.put(f"{path}/decision", json={"decision": "being_worked"}).status_code == 204
    assert leads(api)["Acme Brokers"]["status"] == "being_worked"
    first, second = api.post(f"{path}/pursue").json(), api.post(f"{path}/pursue").json()
    assert first["slug"] == second["slug"] == "acme-brokers"
    assert first["verticalSlug"] == "insurance-brokerages"
    assert leads(api)["Acme Brokers"]["status"] == "prospect"
    assert vertical(api)["prospectCount"] == 1
    # The territory is separate: this lead is not in another vertical.
    elsewhere = path.replace("insurance-brokerages", "property-management")
    assert api.post(f"{elsewhere}/pursue").status_code == 404


def test_a_lead_never_takes_over_a_sample_company(api: TestClient) -> None:
    load(listing("Meridell Foods"))
    lead = leads(api)["Meridell Foods"]["id"]
    pursued = api.post(f"/verticals/insurance-brokerages/leads/{lead}/pursue").json()
    assert pursued["slug"] == "meridell-foods-2"


def test_results_survive_later_stage_changes(api: TestClient) -> None:
    api.post("/companies", json={"name": "Acme", "vertical": "insurance-brokerages"})
    for stage in ("conversation", "opportunity", "outreach"):
        assert api.put("/prospects/acme/stage", json={"stage": stage}).json()["stage"] == stage
    counts = vertical(api)
    assert (counts["conversationCount"], counts["opportunityCount"]) == (1, 1)
    assert api.put("/prospects/acme/stage", json={"stage": "won"}).status_code == 422
    assert api.put("/prospects/nope/stage", json={"stage": "outreach"}).status_code == 404


def test_only_recent_reliable_news_is_a_reason_to_call(api: TestClient) -> None:
    class News:
        name = "news"
        label = "News"

        def __init__(self, days_ago: int) -> None:
            self.published = datetime.now(UTC).date() - timedelta(days=days_ago)

        def is_configured(self) -> bool:
            return True

        def collect(self, subject: Subject) -> list[Evidence]:
            return [
                Evidence(
                    kind=EvidenceKind.NEWS,
                    url="https://news.example/1",
                    title="Acme Bolt Widgets acquires Zenith",
                    publisher="news.example",
                    published_on=self.published,
                    excerpt="Acme Bolt Widgets has acquired Zenith.",
                )
            ]

    api.post("/companies", json={"name": "Acme Bolt Widgets", "vertical": "insurance-brokerages"})
    for days_ago, expected in ((400, None), (10, "Acme Bolt Widgets acquires Zenith")):
        run = api.post("/companies/acme-bolt-widgets/research-runs").json()["id"]
        work_once(URL, collectors_for=lambda _, days=days_ago: [News(days)])
        trigger = api.get("/prospects/acme-bolt-widgets").json()["trigger"]
        assert (trigger and trigger["statement"]) == expected
        finding = api.get(f"/research-runs/{run}").json()["findings"][0]
        assert "Acquisition financing" in finding["possibleRelevance"]
    assert vertical(api)["acquisitionCount"] == 1


def test_unlikely_prospects_are_hidden_but_kept(api: TestClient) -> None:
    load(
        listing("Acme Brokers", size=20),
        listing("Giant Brokers", size=500),
        listing("Halden Brokers Canada", size=20),
        listing("Tiny Brokers", size=1),
    )
    with repo.connect(URL) as conn:
        repo.save_public_companies(conn, ["Halden Brokers Inc.", "HALDEN BROKERS INC"])
    found = leads(api)
    # The ideal size comes first, then the rest by size. Nothing is dropped.
    assert list(found) == ["Acme Brokers", "Halden Brokers Canada", "Giant Brokers", "Tiny Brokers"]
    assert {n: lead["hiddenBy"] for n, lead in found.items()} == {
        "Acme Brokers": None,
        "Halden Brokers Canada": "chains",
        "Giant Brokers": "institutions",
        "Tiny Brokers": None,
    }
    assert (vertical(api)["leadCount"], vertical(api)["potentialCount"]) == (4, 2)

    path = f"/verticals/insurance-brokerages/leads/{found['Giant Brokers']['id']}"
    changed = api.put(f"{path}/classification", json={"classification": "target"}).json()
    assert (changed["hiddenBy"], changed["isManual"]) == (None, True)
    assert vertical(api)["potentialCount"] == 3
    restored = api.put(f"{path}/classification", json={"classification": None}).json()
    assert (restored["hiddenBy"], restored["isManual"]) == ("institutions", False)
    api.post(f"{path}/pursue")  # A pursued lead always counts.
    assert vertical(api)["potentialCount"] == 3


def test_the_ideal_size_can_be_changed(api: TestClient) -> None:
    load(listing("Giant Brokers", size=500))
    path = "/verticals/insurance-brokerages/ideal-size"
    before = vertical(api)
    try:
        size = {"idealMinEmployees": 10, "idealMaxEmployees": 900}
        assert api.put(path, json=size).status_code == 204
        assert leads(api)["Giant Brokers"]["hiddenBy"] is None
        assert api.put(path, json={**size, "idealMinEmployees": 901}).status_code == 422
    finally:
        api.put(path, json={k: before[k] for k in ("idealMinEmployees", "idealMaxEmployees")})


# Ownership


class Pages:
    """A company website that says one thing, or cannot be read."""

    name = "ownership_pages"
    label = "Company website"

    def __init__(self, text: str | None) -> None:
        self.text = text

    def is_configured(self) -> bool:
        return True

    def collect(self, subject: Subject) -> list[Evidence]:
        if self.text is None:
            raise SourceUnavailable("Could not reach the source")
        return [
            Evidence(
                kind=EvidenceKind.COMPANY_WEBSITE,
                url="https://acme.example/about",
                title=subject.name,
                publisher=subject.name,
                excerpt=self.text,
            )
        ]


class Register(Pages):
    name = "register"
    label = "Register"

    def collect(self, subject: Subject) -> list[Evidence]:
        return []


GROUP = "We are a division of Osprey Holdings."
LEADS = "/verticals/insurance-brokerages/leads"


def check(text: str | None) -> bool:
    return check_ownership_once(URL, [Pages(text), Register(None)])


def test_ownership_is_checked_stored_with_evidence_and_hides_nothing(api: TestClient) -> None:
    load(listing("Acme Brokers"))
    lead = leads(api)["Acme Brokers"]
    assert (lead["ownership"]["ownership"], lead["ownership"]["checkedAt"]) == ("unknown", None)

    queued = api.post("/verticals/insurance-brokerages/ownership-checks")
    assert (queued.status_code, queued.json()) == (202, {"queued": 1})
    assert leads(api)["Acme Brokers"]["ownership"]["isChecking"]
    assert check(GROUP) and not check(GROUP)

    after = leads(api)["Acme Brokers"]
    found = after.pop("ownership")
    lead.pop("ownership")
    assert after == lead  # Classification, filters and status are untouched.
    assert (found["ownership"], found["parentName"]) == ("part_of_group", "Osprey Holdings")
    assert (found["isManual"], found["isChecking"], found["confidence"]) == (False, False, "high")
    [evidence] = found["evidence"]
    assert evidence["url"] == "https://acme.example/about"
    assert (evidence["quote"], bool(evidence["retrievedAt"])) == (GROUP, True)
    assert [s["status"] for s in found["sources"]] == ["collected", "empty", "unavailable"]
    # Already answered, so a second batch has nothing to do.
    again = api.post("/verticals/insurance-brokerages/ownership-checks").json()
    assert again == {"queued": 0}


def test_a_correction_outlives_checks_and_directory_reloads(api: TestClient) -> None:
    load(listing("Acme Brokers"))
    path = f"{LEADS}/{leads(api)['Acme Brokers']['id']}"
    corrected = api.put(
        f"{path}/ownership", json={"ownership": "independent", "note": " Met the owner "}
    ).json()
    assert (corrected["isManual"], corrected["note"]) == (True, "Met the owner")
    assert api.post(f"{path}/ownership-check").json()["isChecking"]
    check(GROUP)
    load(listing("Acme Brokers", size=20))
    found = leads(api)["Acme Brokers"]["ownership"]
    assert (found["ownership"], found["parentName"]) == ("independent", None)
    assert (found["checkedOwnership"], found["checkedParentName"]) == (
        "part_of_group",
        "Osprey Holdings",
    )

    released = api.put(f"{path}/ownership", json={"ownership": None}).json()
    assert (released["ownership"], released["isManual"]) == ("part_of_group", False)
    with repo.connect(URL) as conn:
        kept = conn.execute("SELECT count(*) AS n FROM ownership_corrections").fetchall()
    assert kept[0]["n"] == 2  # Both decisions stay on record.


def test_a_gap_in_a_later_check_does_not_erase_the_answer(api: TestClient) -> None:
    load(listing("Acme Brokers"))
    path = f"{LEADS}/{leads(api)['Acme Brokers']['id']}/ownership-check"
    for text, expected in [
        (GROUP, "part_of_group"),
        (None, "part_of_group"),  # The website was down.
        ("We sell insurance.", "unknown"),  # The website no longer says so.
    ]:
        api.post(path)
        check(text)
        assert leads(api)["Acme Brokers"]["ownership"]["ownership"] == expected


def test_a_check_that_reads_nothing_fails(api: TestClient) -> None:
    load(listing("Acme Brokers"))
    api.post(f"{LEADS}/{leads(api)['Acme Brokers']['id']}/ownership-check")
    check_ownership_once(URL, [Pages(None)])
    found = leads(api)["Acme Brokers"]["ownership"]
    assert found["checkedAt"] is None
    assert "nothing is known" in found["error"]


def test_ownership_follows_the_company(api: TestClient) -> None:
    """From one listing to another, and into the pipeline."""
    load(listing("Acme Brokers"), listing("Acme Brokers", code=524291))
    lead = leads(api)["Acme Brokers"]
    api.put(f"{LEADS}/{lead['id']}/ownership", json={"ownership": "independent"})
    prospect = api.post(f"{LEADS}/{lead['id']}/pursue").json()
    assert prospect["ownership"]["ownership"] == "independent"

    # A company added by hand keeps its correction when it is later found in the directory.
    api.post("/companies", json={"name": "Birch Brokers"})
    api.put(
        "/prospects/birch-brokers/ownership",
        json={"ownership": "part_of_group", "parentName": "Osprey"},
    )
    load(listing("Birch Brokers"))
    birch = leads(api)["Birch Brokers"]
    api.post(f"{LEADS}/{birch['id']}/pursue")
    assert api.get("/prospects/birch-brokers").json()["ownership"]["parentName"] == "Osprey"


def test_ownership_errors(api: TestClient) -> None:
    # Fictional companies are never looked up.
    assert api.post("/prospects/halvorsen-cold-chain/ownership-check").status_code == 404
    assert api.post("/verticals/nope/ownership-checks").status_code == 404
    api.post("/companies", json={"name": "Birch Brokers"})
    bad = api.put("/prospects/birch-brokers/ownership", json={"ownership": "maybe"})
    assert bad.status_code == 422


def test_a_stalled_ownership_check_is_retried_then_given_up(api: TestClient) -> None:
    api.post("/companies", json={"name": "Birch Brokers"})
    api.post("/prospects/birch-brokers/ownership-check")
    with repo.connect(URL) as conn:
        conn.autocommit = True
        for _ in range(repo.MAX_ATTEMPTS):
            assert repo.claim_ownership_check(conn) is not None
            assert repo.claim_ownership_check(conn) is None
            conn.execute("UPDATE ownership_checks SET started_at = now() - interval '1 hour'")
        assert repo.claim_ownership_check(conn) is None
    found = api.get("/prospects/birch-brokers").json()["ownership"]
    assert (found["isChecking"], "several times" in found["error"]) == (False, True)


# News


class Wire:
    """A news source with the given headlines, which it can fail to deliver."""

    name = "wire"
    label = "Wire"

    def __init__(self, *titles: str, down: bool = False, behind: bool = False) -> None:
        self.titles, self.down, self.behind = titles, down, behind
        self.asked: list[datetime] = []

    def read(self, since: datetime, watchlist: Watchlist) -> NewsBatch:
        self.asked.append(since)
        if self.down:
            raise SourceUnavailable("The wire is down")
        today = datetime.now(UTC)
        matches = [
            Match(
                key,
                Evidence(
                    kind=EvidenceKind.NEWS,
                    url=f"https://wire.example/{number}",
                    title=title,
                    publisher="Wire",
                    published_on=today.date(),
                    excerpt=title,
                ),
            )
            for number, title in enumerate(self.titles)
            for key in watchlist.find(title)
        ]
        return NewsBatch(matches, since, today, self.behind)


def read_news(wire: Wire) -> bool:
    return read_news_once(URL, [wire], PublicWebFetcher())


def due_again() -> None:
    with repo.connect(URL) as conn:
        conn.execute("UPDATE news_sources SET checked_at = now() - interval '1 hour'")


DEAL = "Tamarind Ridge Brokers acquires a Mississauga firm"
MENTION = "Tamarind Ridge Brokers at the Mississauga food drive"


def test_news_reaches_leads_the_vertical_and_the_prospect(api: TestClient) -> None:
    load(listing("Tamarind Ridge Brokers"), listing("Quiet Harbour Brokers"))
    assert read_news(Wire(DEAL, MENTION, "Another firm in Mississauga acquires a rival"))
    lead = leads(api)["Tamarind Ridge Brokers"]
    assert (lead["trigger"]["category"], lead["trigger"]["statement"]) == ("acquisition", DEAL)
    assert leads(api)["Quiet Harbour Brokers"]["trigger"] is None

    news = api.get("/verticals/insurance-brokerages/news").json()
    [company] = news["companies"]
    assert company["name"] == "Tamarind Ridge Brokers"
    [finding] = company["findings"]
    assert (finding["isReasonToCall"], finding["evidence"][0]["url"]) == (
        True,
        "https://wire.example/0",
    )
    assert [m["title"] for m in company["mentions"]] == [MENTION]
    assert news["sources"][0]["label"] == "Wire"

    slug = api.post(f"{LEADS}/{lead['id']}/pursue").json()["slug"]
    assert api.get(f"/prospects/{slug}").json()["trigger"]["statement"] == DEAL
    assert vertical(api)["acquisitionCount"] == 1
    assert len(api.get(f"/prospects/{slug}/news").json()["companies"][0]["findings"]) == 1
    assert api.get("/prospects/halvorsen-cold-chain/news").status_code == 404


def test_a_failed_source_continues_where_it_stopped(api: TestClient) -> None:
    load(listing("Tamarind Ridge Brokers"))
    assert read_news(first := Wire(down=True))
    failed = api.get("/verticals/insurance-brokerages/news").json()["sources"][0]
    assert failed["error"] == "The wire is down"
    assert not read_news(Wire(DEAL))  # Not hammered: it waits its turn.
    due_again()
    assert read_news(second := Wire(DEAL, behind=True))
    assert second.asked == first.asked  # Nothing skipped.
    assert read_news(Wire(DEAL))  # Behind, so it goes straight on.
    assert not read_news(Wire(DEAL))
    news = api.get("/verticals/insurance-brokerages/news").json()
    assert news["sources"][0]["error"] is None
    assert len(news["companies"][0]["findings"]) == 1  # Read twice, stored once.


def test_ownership_uses_the_news_and_says_when_none_was_read(api: TestClient) -> None:
    load(listing("Tamarind Ridge Brokers"))
    path = f"{LEADS}/{leads(api)['Tamarind Ridge Brokers']['id']}/ownership-check"
    read_news(Wire("Osprey Group acquires Tamarind Ridge Brokers"))
    api.post(path)
    check("We sell insurance.")
    found = leads(api)["Tamarind Ridge Brokers"]["ownership"]
    assert (found["ownership"], found["parentName"]) == ("part_of_group", "Osprey Group")
    assert found["evidence"][0]["publisher"] == "Wire"


def test_no_companies_means_no_reading(api: TestClient) -> None:
    assert not read_news(wire := Wire(DEAL))
    assert wire.asked == []
