from typing import Protocol

from smarter_research.schema import Evidence, Subject


class SourceUnavailable(Exception):
    """The source could not be read, so nothing is known either way."""


class NotConfigured(Exception):
    """The collector needs credentials that have not been supplied."""


class NotApplicable(Exception):
    """The source does not apply to this company."""


class Collector(Protocol):
    """One type of source. An empty list means it was read and had nothing."""

    @property
    def name(self) -> str: ...

    @property
    def label(self) -> str: ...

    def is_configured(self) -> bool: ...

    def collect(self, subject: Subject) -> list[Evidence]: ...
