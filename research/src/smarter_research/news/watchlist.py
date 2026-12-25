"""Which of many companies an article may be about.

News is read once and compared with every company, instead of searched company by company. A
name that is common words, or shared by others, only counts with something else that fits.
"""

import re
from collections.abc import Iterable
from typing import NamedTuple

from smarter_research.names import (
    GENERIC_NAME_WORDS,
    core_name,
    is_telling,
    places,
    search_name,
    written_names,
)

NEARBY = frozenset(
    "mississauga ontario toronto gta peel brampton oakville burlington hamilton vaughan "
    "markham".split()
)
# Enough for a name that says what the company does, such as "Birch Insurance".
CANADA = NEARBY | {"canada", "canadian", "canadians"}
# After a shortened name these make it someone else: "Tamarind Ridge Insurance Foundation".
OTHER_BODIES = frozenset(
    "foundation association society church school schools college university hospital library "
    "centre center council club museum park".split()
)
WORD = re.compile(r"[A-Za-z0-9]+")
JOINED = re.compile(r"(?<=\w)['’.](?=\w)|(?<=\w)\.")


class Company(NamedTuple):
    key: str
    name: str
    location: str | None


class Name(NamedTuple):
    words: tuple[str, ...]
    key: str
    # One of these must also be in the text. Empty when the name is telling enough.
    context: frozenset[str]
    is_shortened: bool = False


def _words(text: str) -> list[str]:
    return WORD.findall(JOINED.sub("", text))


class Watchlist:
    def __init__(self, companies: Iterable[Company]) -> None:
        self._by_first: dict[str, list[Name]] = {}
        for company in companies:
            for entry in _forms(company):
                self._by_first.setdefault(entry.words[0], []).append(entry)

    def find(self, text: str, domain: str = "") -> set[str]:
        """Keys of the companies the text names."""
        original = _words(text)
        lower = [word.lower() for word in original]
        found: set[str] = set()
        context: set[str] | None = None
        for start, word in enumerate(lower):
            for name in self._by_first.get(word, ()) or self._by_first.get(word[:-1], ()):
                end = start + len(name.words)
                if name.key in found or not _same(lower[start:end], name.words):
                    continue
                following = "".join(lower[end : end + 1])
                if name.is_shortened and {following, following.removesuffix("s")} & OTHER_BODIES:
                    continue
                # A name is written with capitals: "summit insurance rates" is not a company.
                if not all(w[0].isupper() or w[0].isdigit() for w in original[start:end]):
                    continue
                if name.context:
                    if context is None:
                        context = {*lower, "canada"} if domain.endswith(".ca") else set(lower)
                    if not context & name.context:
                        continue
                found.add(name.key)
        return found


def _same(found: list[str], name: tuple[str, ...]) -> bool:
    # "Acme's" is read as "acmes".
    return len(found) == len(name) and (
        found[:-1] == list(name[:-1]) and found[-1] in (name[-1], f"{name[-1]}s")
    )


def _forms(company: Company) -> Iterable[Name]:
    town = frozenset(word for place in places(company.location) for word in place.split())
    core = core_name(company.name).split()
    if all(word in GENERIC_NAME_WORDS for word in core) or len("".join(core)) < 3:
        return
    if len(core) == 1 or not is_telling(core):
        # "PointFour" is no ordinary word. "Summit" and "R & R" are, so they need their town, and
        # their ending if they have one: "Summit Group".
        coined = re.search(r"[a-z][A-Z]", company.name) and len(core[0]) >= 6
        full = tuple(word.lower() for word in _words(search_name(company.name)))
        if coined:
            yield Name(tuple(core), company.key, frozenset())
        elif town:
            yield Name(full, company.key, town)
        return
    for written in written_names(company.name):
        words = written.split()
        telling = sum(word not in GENERIC_NAME_WORDS for word in words)
        if telling >= 2 and len(words) >= 3:
            context = frozenset[str]()
        else:
            context = (CANADA if telling < len(words) else NEARBY) | town
        yield Name(tuple(words), company.key, context, written != " ".join(core))
