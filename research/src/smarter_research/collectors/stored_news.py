"""News that was already read in bulk and found to name the company. See `news/`."""

from smarter_research.collectors.base import SourceUnavailable
from smarter_research.schema import Evidence, Subject


class StoredNewsCollector:
    name = "news"
    label = "News feeds and GDELT"

    def __init__(self, articles: list[Evidence] | None) -> None:
        """None when no news has been read yet."""
        self._articles = articles

    def is_configured(self) -> bool:
        return True

    def collect(self, subject: Subject) -> list[Evidence]:
        if self._articles is None:
            raise SourceUnavailable("No news has been read yet. The worker reads it in turn")
        return self._articles
