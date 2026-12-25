"""Company name comparison."""

import re

LEGAL_SUFFIXES = {
    "inc", "incorporated", "corp", "corporation", "co", "company", "llc", "ltd", "limited",
    "plc", "lp", "llp", "holdings", "group", "the",
}  # fmt: skip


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
