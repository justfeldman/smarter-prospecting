"""Runs against a real PostgreSQL. Set TEST_DATABASE_URL to an empty scratch database."""

import json
import os
from collections.abc import Iterator

import psycopg
import pytest
from fastapi.testclient import TestClient
from smarter_ai.schema import Finding
from smarter_backend import repository as repo
from smarter_backend.api import app
from smarter_backend.migrate import migrate
from smarter_backend.worker import work_once
from smarter_research.collectors.base import SourceUnavailable
from smarter_research.schema import Evidence, Subject

URL = os.environ.get("TEST_DATABASE_URL", "")
pytestmark = pytest.mark.skipif(not URL, reason="TEST_DATABASE_URL is not set")


@pytest.fixture
def api(monkeypatch: pytest.MonkeyPatch) -> Iterator[TestClient]:
    monkeypatch.setenv("DATABASE_URL", URL)
    monkeypatch.delenv("BRAVE_SEARCH_API_KEY", raising=False)
    migrate(URL)
    with psycopg.connect(URL) as conn:
        conn.execute("TRUNCATE research_runs CASCADE")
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
    assert [c["slug"] for c in api.get("/companies").json()] == ["acme-widgets"]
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
    assert configured == {"company_website": True, "web_search": False, "sec_edgar": True}
