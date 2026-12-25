"""HTTP API. There is no sign-in yet, so it only listens on this machine."""

import asyncio
from collections.abc import AsyncIterator, Iterator
from contextlib import asynccontextmanager
from typing import Annotated
from uuid import UUID

import uvicorn
from fastapi import Depends, FastAPI, HTTPException, Request, Response
from fastapi.responses import StreamingResponse
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool
from smarter_research.engine import live_collectors
from starlette.concurrency import run_in_threadpool

from smarter_backend import repository as repo
from smarter_backend.contracts import (
    ChecksQueued,
    IdealSize,
    LeadClassification,
    LeadDecision,
    LeadOut,
    NewCompany,
    NewsOut,
    OwnershipCorrection,
    OwnershipOut,
    ProspectOut,
    ProviderOut,
    RunDetail,
    RunSummary,
    StageChange,
    VerticalOut,
)
from smarter_backend.settings import database_url

EVENT_INTERVAL_SECONDS = 0.5
KEEP_ALIVE_EVERY = 30  # Intervals without a change.


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    with ConnectionPool(
        database_url(),
        kwargs={"row_factory": dict_row},
        min_size=1,
        max_size=10,
        check=ConnectionPool.check_connection,
    ) as pool:
        app.state.pool = pool
        yield


app = FastAPI(title="Smarter Prospecting API", lifespan=lifespan)


def connection(request: Request) -> Iterator[repo.Connection]:
    with request.app.state.pool.connection() as conn:
        yield conn


Db = Annotated[repo.Connection, Depends(connection)]


@app.get("/providers")
def providers() -> list[ProviderOut]:
    return [
        ProviderOut(name=c.name, label=c.label, configured=c.is_configured())
        for c in live_collectors()
    ]


@app.get("/verticals")
def verticals(db: Db) -> list[VerticalOut]:
    return repo.list_verticals(db)


@app.get("/verticals/{vertical}/leads")
def leads(vertical: str, db: Db) -> list[LeadOut]:
    found = repo.list_leads(db, vertical)
    if found is None:
        raise HTTPException(404, "Vertical not found")
    return found


@app.post("/verticals/{vertical}/leads/{lead_id}/pursue", status_code=201)
def pursue_lead(vertical: str, lead_id: UUID, db: Db) -> ProspectOut:
    prospect = repo.pursue_lead(db, vertical, lead_id)
    if prospect is None:
        raise HTTPException(404, "Lead not found")
    return prospect


@app.put("/verticals/{vertical}/leads/{lead_id}/decision", status_code=204)
def decide_lead(vertical: str, lead_id: UUID, change: LeadDecision, db: Db) -> None:
    if not repo.decide_lead(db, vertical, lead_id, change.decision):
        raise HTTPException(404, "Lead not found")


@app.put("/verticals/{vertical}/leads/{lead_id}/classification")
def classify_lead(vertical: str, lead_id: UUID, change: LeadClassification, db: Db) -> LeadOut:
    lead = repo.classify_lead(db, vertical, lead_id, change.classification)
    if lead is None:
        raise HTTPException(404, "Lead not found")
    return lead


def _known(key: str | None) -> str:
    if key is None:
        raise HTTPException(404, "Company not found")
    return key


@app.get("/verticals/{vertical}/news")
def vertical_news(vertical: str, db: Db) -> NewsOut:
    found = repo.vertical_news(db, vertical)
    if found is None:
        raise HTTPException(404, "Vertical not found")
    return found


@app.get("/prospects/{slug}/news")
def prospect_news(slug: str, db: Db) -> NewsOut:
    found = repo.prospect_news(db, slug)
    if found is None:
        raise HTTPException(404, "Prospect not found")
    return found


@app.post("/verticals/{vertical}/ownership-checks", status_code=202)
def check_vertical(vertical: str, db: Db) -> ChecksQueued:
    """Check every potential lead that has not been checked."""
    queued = repo.queue_unchecked_leads(db, vertical)
    if queued is None:
        raise HTTPException(404, "Vertical not found")
    return ChecksQueued(queued=queued)


@app.post("/verticals/{vertical}/leads/{lead_id}/ownership-check", status_code=202)
def check_lead(vertical: str, lead_id: UUID, db: Db) -> OwnershipOut:
    return repo.start_ownership_check(db, _known(repo.lead_key(db, vertical, lead_id)))


@app.put("/verticals/{vertical}/leads/{lead_id}/ownership")
def correct_lead(vertical: str, lead_id: UUID, change: OwnershipCorrection, db: Db) -> OwnershipOut:
    return repo.correct_ownership(db, _known(repo.lead_key(db, vertical, lead_id)), change)


@app.post("/prospects/{slug}/ownership-check", status_code=202)
def check_prospect(slug: str, db: Db) -> OwnershipOut:
    return repo.start_ownership_check(db, _known(repo.company_key(db, slug)))


@app.put("/prospects/{slug}/ownership")
def correct_prospect(slug: str, change: OwnershipCorrection, db: Db) -> OwnershipOut:
    return repo.correct_ownership(db, _known(repo.company_key(db, slug)), change)


@app.put("/verticals/{vertical}/ideal-size", status_code=204)
def set_ideal_size(vertical: str, size: IdealSize, db: Db) -> None:
    if not repo.set_ideal_size(db, vertical, size.ideal_min_employees, size.ideal_max_employees):
        raise HTTPException(404, "Vertical not found")


@app.get("/prospects")
def prospects(db: Db) -> list[ProspectOut]:
    """Companies being pursued. The fictional samples are not included."""
    return repo.list_prospects(db)


@app.get("/prospects/{slug}")
def prospect(slug: str, db: Db) -> ProspectOut:
    found = repo.get_prospect(db, slug)
    if found is None:
        raise HTTPException(404, "Prospect not found")
    return found


@app.put("/prospects/{slug}/stage")
def set_stage(slug: str, change: StageChange, db: Db) -> ProspectOut:
    found = repo.set_stage(db, slug, change.stage)
    if found is None:
        raise HTTPException(404, "Prospect not found")
    return found


@app.post("/companies", status_code=201)
def add_company(new: NewCompany, db: Db) -> ProspectOut:
    company = repo.add_company(db, new)
    if company is None:
        raise HTTPException(409, "A company with this name already exists")
    return company


@app.get("/companies/{slug}/research-runs")
def company_runs(slug: str, db: Db) -> list[RunSummary]:
    return repo.list_runs(db, slug)


@app.post("/companies/{slug}/research-runs", status_code=202)
def start_research(slug: str, db: Db) -> RunDetail:
    """Queue research. If a run is already active, that run is returned."""
    run_id = repo.enqueue_run(db, slug)
    run = repo.get_run(db, run_id) if run_id else None
    if run is None:
        raise HTTPException(404, "Company not found")
    return run


@app.get("/research-runs")
def runs(db: Db) -> list[RunSummary]:
    return repo.list_runs(db)


@app.get("/research-runs/{run_id}")
def run(run_id: UUID, db: Db) -> RunDetail:
    found = repo.get_run(db, run_id)
    if found is None:
        raise HTTPException(404, "Research run not found")
    return found


@app.get("/research-runs/{run_id}/events")
async def run_events(run_id: UUID, request: Request) -> Response:
    """Server-sent events. Each one is the whole run, so a client can reconnect at any time."""

    def load() -> RunDetail | None:
        with request.app.state.pool.connection() as conn:
            return repo.get_run(conn, run_id)

    if await run_in_threadpool(load) is None:
        raise HTTPException(404, "Research run not found")

    async def stream() -> AsyncIterator[str]:
        previous, unchanged = "", 0
        while not await request.is_disconnected():
            current = await run_in_threadpool(load)
            if current is None:
                return
            payload = current.model_dump_json(by_alias=True)
            if payload != previous:
                yield f"data: {payload}\n\n"
                previous, unchanged = payload, 0
            elif (unchanged := unchanged + 1) % KEEP_ALIVE_EVERY == 0:
                yield ": keep-alive\n\n"
            if current.status in ("completed", "failed"):
                return
            await asyncio.sleep(EVENT_INTERVAL_SECONDS)

    return StreamingResponse(
        stream(),
        media_type="text/event-stream",
        # no-transform stops proxies compressing, and so buffering, the stream.
        headers={"Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no"},
    )


def main() -> None:
    uvicorn.run(app, host="127.0.0.1", port=8000)
