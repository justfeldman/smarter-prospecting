"""Takes runs from the queue: collect evidence, store it, analyse it, store findings."""

import logging
import threading
import time
from collections.abc import Callable, Iterator, Sequence
from contextlib import contextmanager
from uuid import UUID

import psycopg
from smarter_ai.rules import RuleBasedAnalyzer
from smarter_ai.schema import Analyzer, reject_unsupported
from smarter_research import engine
from smarter_research.collectors.base import Collector
from smarter_research.schema import SourceStarted, SourceStatus, Subject

from smarter_backend import repository as repo
from smarter_backend.settings import database_url

logger = logging.getLogger(__name__)

POLL_SECONDS = 1.0
HEARTBEAT_SECONDS = 15
NO_SOURCES = "No source could be read, so nothing is known yet. See each source for the reason."

CollectorFactory = Callable[[Subject], Sequence[Collector]]


@contextmanager
def _heartbeat(url: str, run_id: UUID, attempt: int) -> Iterator[None]:
    """Keep the run ours while a slow source is being read."""
    stop = threading.Event()

    def beat() -> None:
        while not stop.wait(HEARTBEAT_SECONDS):
            try:
                with repo.connect(url) as conn:
                    repo.ClaimedRun(conn, run_id, attempt).heartbeat()
            except repo.LostRun:
                return
            except psycopg.Error:
                logger.warning("Heartbeat failed for run %s", run_id)

    thread = threading.Thread(target=beat, daemon=True)
    thread.start()
    try:
        yield
    finally:
        stop.set()
        thread.join()


def work_once(
    url: str,
    collectors_for: CollectorFactory = engine.collectors_for,
    analyzer: Analyzer | None = None,
) -> bool:
    """Process one run. Returns False when the queue is empty."""
    analyzer = analyzer or RuleBasedAnalyzer()
    with repo.connect(url) as conn:
        conn.autocommit = True
        claimed = repo.claim_run(conn)
        if claimed is None:
            return False
        run_id, attempt, subject = claimed
        run = repo.ClaimedRun(conn, run_id, attempt)
        try:
            with _heartbeat(url, run_id, attempt):
                _research(run, subject, collectors_for(subject), analyzer)
        except repo.LostRun:
            logger.warning("Run %s was taken over by another worker", run_id)
        except psycopg.Error:
            raise  # The run stays claimed and is retried once its heartbeat goes stale.
        except Exception:
            logger.exception("Run %s failed", run_id)
            run.fail("Research failed unexpectedly. Try again.")
    return True


def _research(
    run: repo.ClaimedRun, subject: Subject, collectors: Sequence[Collector], analyzer: Analyzer
) -> None:
    run.plan_sources(collectors)
    statuses = set()
    for event in engine.run(subject, collectors):
        if isinstance(event, SourceStarted):
            run.source_started(event.source)
        else:
            run.source_finished(event)
            statuses.add(event.status)

    if not statuses & {SourceStatus.COLLECTED, SourceStatus.EMPTY}:
        run.fail(NO_SOURCES)
        return
    evidence = run.start_analysis(analyzer.name)
    run.complete(reject_unsupported(analyzer.analyze(subject, evidence), evidence))


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    # httpx logs full request URLs, which include the search terms.
    logging.getLogger("httpx").setLevel(logging.WARNING)
    url = database_url()
    logger.info("Worker ready")
    while True:
        try:
            worked = work_once(url)
        except psycopg.Error:
            logger.exception("Database problem; retrying")
            worked = False
        if not worked:
            time.sleep(POLL_SECONDS)
