"""Company name comparison."""

import re

LEGAL_SUFFIXES = {
    "inc", "incorporated", "corp", "corporation", "co", "company", "llc", "ltd", "limited",
    "plc", "lp", "llp", "holdings", "group", "the",
}  # fmt: skip


# Words that many companies share, and so do not tell one from another.
GENERIC_NAME_WORDS = set(
    "management property properties insurance insurances brokers broker brokerage brokerages "
    "agency agencies services service solutions solution systems technologies technology tech "
    "software digital consulting consultants financial partners canada canadian ontario "
    "international global enterprises industries manufacturing foods components realty "
    "travel value added".split()
)


def core_name(name: str) -> str:
    """Lower case, without punctuation or legal suffixes."""
    words = re.sub(r"[^a-z0-9 ]", " ", re.sub(r"['’.]", "", name.lower())).split()
    return " ".join(w for w in words if w not in LEGAL_SUFFIXES) or " ".join(words)


def search_name(name: str) -> str:
    """The name as people write it: legal suffixes off the end, otherwise unchanged."""
    words = name.replace('"', "").split()
    while len(words) > 1 and words[-1].lower().strip(".,") in LEGAL_SUFFIXES:
        words.pop()
    return " ".join(words).rstrip(",")


def mentions(text: str, name: str) -> bool:
    """Whether the text contains the full core name as whole words."""
    normalised = " ".join(re.sub(r"[^a-z0-9 ]", " ", re.sub(r"['’.]", "", text.lower())).split())
    # "Acme's" normalises to "acmes", so an optional possessive s is allowed.
    return re.search(rf"\b{re.escape(core_name(name))}s?\b", normalised) is not None


# Dropping one of these would name another company: "Osprey Canada" is not "Osprey".
REGIONS = {"canada", "canadian", "ontario", "international", "global"}


def written_names(name: str) -> list[str]:
    """How others may write it, simplified: "birch insurance brokers", "birch insurance"."""
    words = core_name(name).split()
    names = [" ".join(words)]
    # The start must tell the company apart: initials such as "R & R" do not.
    if len(words) >= 3 and words[-1] in GENERIC_NAME_WORDS - REGIONS and is_telling(words[:-1]):
        names.append(" ".join(words[:-1]))
    return names


def is_telling(words: list[str]) -> bool:
    return len("".join(word for word in words if word not in GENERIC_NAME_WORDS)) >= 4


def names_company(text: str, name: str) -> bool:
    return any(mentions(text, written) for written in written_names(name))


def places(location: str | None) -> set[str]:
    """The town and similar parts of an address, in lower case. Never streets or codes."""
    parts = [part.strip().lower() for part in (location or "").split(",")]
    return {p for p in parts if len(p) > 3 and p.replace(" ", "").isalpha()}
