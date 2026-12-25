"""Takes runs from the queue: collect evidence, store it, analyse it, store findings."""

import logging
import threading
import time
from collections.abc import Callable, Iterator, Sequence
from contextlib import contextmanager
from uuid import UUID

import psycopg
from smarter_ai import ownership
from smarter_ai.rules import RuleBasedAnalyzer
from smarter_ai.schema import Analyzer, reject_unsupported
from smarter_research import engine
from smarter_research.collectors.base import Collector, SourceUnavailable
from smarter_research.directories import listed, mississauga
from smarter_research.schema import SourceFinished, SourceStarted, SourceStatus, Subject

from smarter_backend import repository as repo
from smarter_backend.settings import database_url

logger = logging.getLogger(__name__)

POLL_SECONDS = 1.0
HEARTBEAT_SECONDS = 15
DIRECTORY_MAX_AGE_DAYS = 7
DIRECTORY_CHECK_SECONDS = 3600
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


def check_ownership_once(url: str, collectors: Sequence[Collector]) -> bool:
    """Look up who owns one company. Returns False when nothing is waiting."""
    with repo.connect(url) as conn:
        conn.autocommit = True
        claimed = repo.claim_ownership_check(conn)
        if claimed is None:
            return False
        check_id, attempt, subject = claimed
        try:
            events = [e for e in engine.run(subject, collectors) if isinstance(e, SourceFinished)]
            if not {e.status for e in events} & {SourceStatus.COLLECTED, SourceStatus.EMPTY}:
                repo.fail_ownership_check(conn, check_id, attempt, NO_SOURCES)
                return True
            evidence = [item for event in events for item in event.evidence]
            repo.complete_ownership_check(
                conn,
                check_id,
                attempt,
                ownership.ANALYZER,
                list(zip(collectors, events, strict=True)),
                ownership.conclude(subject, evidence),
            )
        except psycopg.Error:
            raise  # The check stays claimed and is retried once it goes stale.
        except Exception:
            logger.exception("Ownership check %s failed", check_id)
            repo.fail_ownership_check(
                conn, check_id, attempt, "The check failed unexpectedly. Try again."
            )
    return True


def refresh_directories(url: str) -> None:
    """Load the business directory and the list of public companies, weekly."""
    with repo.connect(url) as conn:
        conn.autocommit = True
        if repo.directory_is_due(conn, mississauga.NAME, DIRECTORY_MAX_AGE_DAYS):
            logger.info("Loading the business directory")
            found = mississauga.fetch()
            repo.save_directory(conn, mississauga.NAME, found)
            logger.info("Loaded %s businesses", len(found))
        if repo.public_companies_due(conn, DIRECTORY_MAX_AGE_DAYS):
            names = listed.fetch_names()
            repo.save_public_companies(conn, names)
            logger.info("Loaded %s stock market companies", len(names))


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    # httpx logs full request URLs, which include the search terms.
    logging.getLogger("httpx").setLevel(logging.WARNING)
    url = database_url()
    logger.info("Worker ready")
    next_directory_check = 0.0
    ownership_sources = engine.ownership_collectors()
    while True:
        try:
            if time.monotonic() >= next_directory_check:
                next_directory_check = time.monotonic() + DIRECTORY_CHECK_SECONDS
                refresh_directories(url)
        except SourceUnavailable as error:
            logger.warning("%s. Trying again in an hour", error)
        except psycopg.Error:
            logger.exception("The directory could not be saved")
        try:
            # Research someone asked for comes before ownership checks, which queue by the hundred.
            worked = work_once(url) or check_ownership_once(url, ownership_sources)
        except psycopg.Error:
            logger.exception("Database problem; retrying")
            worked = False
        if not worked:
            time.sleep(POLL_SECONDS)
