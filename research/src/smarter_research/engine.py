"""Runs collectors for one company and reports what each source gave."""

import logging
import os
from collections.abc import Iterator, Sequence

from smarter_research.collectors.base import (
    Collector,
    NotApplicable,
    NotConfigured,
    SourceUnavailable,
)
from smarter_research.collectors.edgar import EdgarCollector
from smarter_research.collectors.gleif import GleifCollector
from smarter_research.collectors.ownership_pages import OwnershipPagesCollector
from smarter_research.collectors.sample import SampleCollector
from smarter_research.collectors.search import (
    BraveSearch,
    OwnershipSearchCollector,
    SearchCollector,
)
from smarter_research.collectors.stored_news import StoredNewsCollector
from smarter_research.collectors.website import WebsiteCollector
from smarter_research.http import PublicWebFetcher
from smarter_research.schema import (
    EngineEvent,
    Evidence,
    SourceFinished,
    SourceStarted,
    SourceStatus,
    Subject,
)

logger = logging.getLogger(__name__)


def live_collectors(news: list[Evidence] | None = None) -> list[Collector]:
    """Takes the news already read about the company, or None when none has been read."""
    fetcher = PublicWebFetcher()
    return [
        WebsiteCollector(fetcher),
        StoredNewsCollector(news),
        SearchCollector(BraveSearch(os.environ.get("BRAVE_SEARCH_API_KEY"))),
        EdgarCollector(fetcher),
    ]


def collectors_for(subject: Subject, news: list[Evidence] | None = None) -> list[Collector]:
    """Fictional companies must never reach the web: the name could match a real business."""
    return [SampleCollector()] if subject.is_sample else live_collectors(news)


def ownership_collectors() -> list[Collector]:
    """Sources that may state who owns a company. Add a collector here to connect another.

    Keep the list for a batch: some sources limit how often they may be asked.
    """
    return [
        OwnershipPagesCollector(PublicWebFetcher()),
        GleifCollector(PublicWebFetcher()),
        OwnershipSearchCollector(BraveSearch(os.environ.get("BRAVE_SEARCH_API_KEY"))),
    ]


def run(subject: Subject, collectors: Sequence[Collector]) -> Iterator[EngineEvent]:
    """Yield progress and evidence. One failing source never stops the others."""
    for collector in collectors:
        yield SourceStarted(source=collector.name)
        yield _collect(collector, subject)


def _collect(collector: Collector, subject: Subject) -> SourceFinished:
    def finished(status: SourceStatus, detail: str) -> SourceFinished:
        return SourceFinished(source=collector.name, status=status, detail=detail)

    try:
        evidence = collector.collect(subject)
    except NotConfigured as error:
        return finished(SourceStatus.NOT_CONFIGURED, str(error))
    except NotApplicable as error:
        return finished(SourceStatus.SKIPPED, str(error))
    except SourceUnavailable as error:
        return finished(SourceStatus.UNAVAILABLE, str(error))
    except Exception:
        logger.exception("Collector %s failed", collector.name)
        return finished(SourceStatus.UNAVAILABLE, "The collector failed unexpectedly")

    if not evidence:
        return finished(SourceStatus.EMPTY, "Nothing found")
    count = len(evidence)
    return SourceFinished(
        source=collector.name,
        status=SourceStatus.COLLECTED,
        detail=f"{count} {'item' if count == 1 else 'items'} collected",
        evidence=evidence,
    )
