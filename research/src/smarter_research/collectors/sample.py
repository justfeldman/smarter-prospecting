"""Fictional sources for the fictional companies. Never touches the network."""

import json
from importlib.resources import files

from smarter_research.schema import Evidence, Subject


class SampleCollector:
    name = "sample_sources"
    label = "Sample sources (fictional)"

    def is_configured(self) -> bool:
        return True

    def collect(self, subject: Subject) -> list[Evidence]:
        path = files("smarter_research") / "sample_evidence.json"
        items = json.loads(path.read_text(encoding="utf-8")).get(subject.slug, [])
        return [Evidence.model_validate(item) for item in items]
