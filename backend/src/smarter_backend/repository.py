"""All SQL. Nothing else in the project touches the database."""

import re
from collections.abc import Sequence
from typing import Any
from uuid import UUID

import psycopg
from psycopg.rows import DictRow, dict_row
from smarter_ai.schema import Finding
from smarter_research.collectors.base import Collector
from smarter_research.schema import Evidence, SourceFinished, SourceStatus, Subject

from smarter_backend.contracts import (
    CompanyOut,
    EvidenceOut,
    FindingOut,
    NewCompany,
    RunDetail,
    RunSummary,
    SourceOut,
)

Connection = psycopg.Connection[DictRow]

STALE_AFTER_SECONDS = 60
MAX_ATTEMPTS = 3

RUN_COLUMNS = """
    SELECT r.id, c.slug AS company_slug, c.name AS company_name, c.is_sample, r.status, r.error,
           r.created_at, r.finished_at, r.analyzer,
           (SELECT count(*) FROM findings f WHERE f.run_id = r.id) AS finding_count
    FROM research_runs r JOIN companies c ON c.id = r.company_id
"""


class LostRun(Exception):
    """Another worker has taken this run over."""


def connect(url: str) -> Connection:
    return psycopg.connect(url, row_factory=dict_row)


# Companies


def list_added_companies(conn: Connection) -> list[CompanyOut]:
    rows = conn.execute("SELECT * FROM companies WHERE NOT is_sample ORDER BY created_at DESC")
    return [CompanyOut.model_validate(row) for row in rows]


def get_company(conn: Connection, slug: str) -> CompanyOut | None:
    row = conn.execute("SELECT * FROM companies WHERE slug = %s", (slug,)).fetchone()
    return CompanyOut.model_validate(row) if row else None


def add_company(conn: Connection, new: NewCompany) -> CompanyOut | None:
    """Return None when a company with this name already exists."""
    slug = re.sub(r"[^a-z0-9]+", "-", new.name.lower()).strip("-")
    row = conn.execute(
        """INSERT INTO companies (slug, name, website, ticker) VALUES (%s, %s, %s, upper(%s))
           ON CONFLICT (slug) DO NOTHING RETURNING *""",
        (slug, new.name, new.website, new.ticker),
    ).fetchone()
    return CompanyOut.model_validate(row) if row else None


# Runs, as read by the API


def enqueue_run(conn: Connection, slug: str) -> UUID | None:
    """Queue a run, or return the one already active. None when there is no such company."""
    row = conn.execute(
        """INSERT INTO research_runs (company_id) SELECT id FROM companies WHERE slug = %(slug)s
           ON CONFLICT (company_id) WHERE status IN ('queued', 'collecting', 'analyzing')
           DO UPDATE SET company_id = excluded.company_id
           RETURNING id""",
        {"slug": slug},
    ).fetchone()
    return row["id"] if row else None


def list_runs(conn: Connection, slug: str | None = None, limit: int = 30) -> list[RunSummary]:
    rows = conn.execute(
        RUN_COLUMNS
        + """WHERE %(slug)s::text IS NULL OR c.slug = %(slug)s
             ORDER BY r.created_at DESC LIMIT %(limit)s""",
        {"slug": slug, "limit": limit},
    )
    return [RunSummary.model_validate(row) for row in rows]


def get_run(conn: Connection, run_id: UUID) -> RunDetail | None:
    run = conn.execute(RUN_COLUMNS + "WHERE r.id = %s", (run_id,)).fetchone()
    if run is None:
        return None
    sources = conn.execute(
        "SELECT * FROM research_run_sources WHERE run_id = %s ORDER BY position", (run_id,)
    ).fetchall()
    evidence_count = conn.execute(
        "SELECT count(*) AS n FROM evidence WHERE run_id = %s", (run_id,)
    ).fetchall()[0]["n"]
    findings = conn.execute(
        "SELECT * FROM findings WHERE run_id = %s ORDER BY published_on DESC NULLS LAST, statement",
        (run_id,),
    ).fetchall()
    cited: dict[UUID, list[EvidenceOut]] = {}
    for row in conn.execute(
        """SELECT fe.finding_id, e.* FROM finding_evidence fe
           JOIN evidence e ON e.id = fe.evidence_id
           WHERE e.run_id = %s ORDER BY e.published_on NULLS LAST, e.url""",
        (run_id,),
    ):
        cited.setdefault(row["finding_id"], []).append(EvidenceOut.model_validate(row))
    return RunDetail(
        **run,
        sources=[SourceOut.model_validate(s) for s in sources],
        evidence_count=evidence_count,
        findings=[FindingOut(**f, evidence=cited[f["id"]]) for f in findings],
    )


# Runs, as worked on by the worker


def claim_run(conn: Connection) -> tuple[UUID, int, Subject] | None:
    """Take the oldest waiting run, or one whose worker has stopped responding."""
    with conn.transaction():
        conn.execute(
            """UPDATE research_runs SET status = 'failed', finished_at = now(),
                      error = 'Research stopped unexpectedly several times. Try again.'
               WHERE status IN ('collecting', 'analyzing') AND attempt >= %s
                 AND heartbeat_at < now() - make_interval(secs => %s)""",
            (MAX_ATTEMPTS, STALE_AFTER_SECONDS),
        )
        run = conn.execute(
            """UPDATE research_runs SET status = 'collecting', attempt = attempt + 1,
                      started_at = now(), heartbeat_at = now()
               WHERE id = (
                   SELECT id FROM research_runs
                   WHERE status = 'queued' OR (status IN ('collecting', 'analyzing')
                         AND heartbeat_at < now() - make_interval(secs => %s))
                   ORDER BY created_at LIMIT 1 FOR UPDATE SKIP LOCKED)
               RETURNING id, attempt, company_id""",
            (STALE_AFTER_SECONDS,),
        ).fetchone()
        if run is None:
            return None
        # A restarted run begins again, without leftovers from the earlier attempt.
        conn.execute("DELETE FROM findings WHERE run_id = %s", (run["id"],))
        conn.execute("DELETE FROM evidence WHERE run_id = %s", (run["id"],))
        conn.execute("DELETE FROM research_run_sources WHERE run_id = %s", (run["id"],))
        company = conn.execute(
            "SELECT slug, name, website, ticker, is_sample FROM companies WHERE id = %s",
            (run["company_id"],),
        ).fetchone()
    return run["id"], run["attempt"], Subject.model_validate(company)


class ClaimedRun:
    """Writes for one attempt at a run. Every write first confirms the attempt still owns it."""

    def __init__(self, conn: Connection, run_id: UUID, attempt: int) -> None:
        self._conn = conn
        self.run_id = run_id
        self._attempt = attempt

    def _set(self, assignments: str, **values: Any) -> None:
        updated = self._conn.execute(
            f"UPDATE research_runs SET heartbeat_at = now() {assignments} "
            "WHERE id = %(id)s AND attempt = %(attempt)s "
            "AND status IN ('collecting', 'analyzing')",
            {"id": self.run_id, "attempt": self._attempt, **values},
        )
        if updated.rowcount == 0:
            raise LostRun(self.run_id)

    def heartbeat(self) -> None:
        with self._conn.transaction():
            self._set("")

    def plan_sources(self, collectors: Sequence[Collector]) -> None:
        with self._conn.transaction():
            self._set("")
            for position, collector in enumerate(collectors):
                self._conn.execute(
                    "INSERT INTO research_run_sources VALUES (%s, %s, %s, %s, %s)",
                    (self.run_id, collector.name, collector.label, position, SourceStatus.PENDING),
                )

    def source_started(self, source: str) -> None:
        with self._conn.transaction():
            self._set("")
            self._update_source(source, SourceStatus.COLLECTING, "")

    def source_finished(self, event: SourceFinished) -> None:
        with self._conn.transaction():
            self._set("")
            self._update_source(event.source, event.status, event.detail)
            for item in event.evidence:
                # The first source to capture a URL keeps it.
                self._conn.execute(
                    """INSERT INTO evidence (run_id, source, kind, url, title, publisher,
                                             published_on, retrieved_at, excerpt, source_codes)
                       VALUES (%(run_id)s, %(source)s, %(kind)s, %(url)s, %(title)s, %(publisher)s,
                               %(published_on)s, %(retrieved_at)s, %(excerpt)s, %(source_codes)s)
                       ON CONFLICT (run_id, url) DO NOTHING""",
                    {**item.model_dump(), "run_id": self.run_id, "source": event.source},
                )

    def _update_source(self, source: str, status: SourceStatus, detail: str) -> None:
        self._conn.execute(
            "UPDATE research_run_sources SET status = %s, detail = %s "
            "WHERE run_id = %s AND source = %s",
            (status, detail, self.run_id, source),
        )

    def start_analysis(self, analyzer: str) -> list[Evidence]:
        """Move on to analysis and return the evidence as stored."""
        with self._conn.transaction():
            self._set(", status = 'analyzing', analyzer = %(analyzer)s", analyzer=analyzer)
            rows = self._conn.execute(
                "SELECT * FROM evidence WHERE run_id = %s ORDER BY retrieved_at, url",
                (self.run_id,),
            ).fetchall()
        return [Evidence.model_validate(row) for row in rows]

    def complete(self, findings: list[Finding]) -> None:
        with self._conn.transaction():
            self._set(", status = 'completed', finished_at = now()")
            for finding in findings:
                self._conn.execute(
                    """WITH f AS (
                           INSERT INTO findings (run_id, category, statement, published_on,
                                                 confidence, confidence_reason)
                           VALUES (%(run_id)s, %(category)s, %(statement)s, %(published_on)s,
                                   %(confidence)s, %(confidence_reason)s)
                           RETURNING id)
                       INSERT INTO finding_evidence
                       SELECT f.id, e.id FROM f, evidence e
                       WHERE e.run_id = %(run_id)s AND e.url = ANY(%(evidence_urls)s)""",
                    {**finding.model_dump(), "run_id": self.run_id},
                )

    def fail(self, error: str) -> None:
        with self._conn.transaction():
            self._set(", status = 'failed', finished_at = now(), error = %(error)s", error=error)
