"""Is a business found in a directory a realistic commercial banking prospect?

Fixed rules over what the directory states. They hide, never delete, and a person's own
classification overrides them. No company names are written here: well-known names are recognised
from the directory's own bank and insurer listings and from a public list of listed companies.
"""

import re
from collections import Counter
from collections.abc import Iterable, Sequence
from enum import StrEnum

from pydantic import BaseModel
from smarter_research.names import core_name

from smarter_ai.rules import GENERIC_NAME_WORDS


class Classification(StrEnum):
    TARGET = "target"
    LARGE = "large"
    NON_TARGET = "non_target"
    NEEDS_REVIEW = "needs_review"


class HiddenBy(StrEnum):
    """The Lead Finder filter that hides a lead."""

    CHAINS = "chains"
    NON_TARGETS = "non_targets"
    INSTITUTIONS = "institutions"
    DUPLICATES = "duplicates"


class Criteria(BaseModel):
    ideal_min_employees: int
    ideal_max_employees: int
    expected_terms: list[str]
    non_target_terms: list[str]
    institution_terms: list[str]
    review_terms: list[str]


class Fit(BaseModel):
    classification: Classification
    reason: str
    hidden_by: HiddenBy | None = None


PLACE_WORDS = {"canada", "canadian", "of", "ontario"}
# Words that do not tell one business from another.
COMMON_WORDS = GENERIC_NAME_WORDS | set(
    "and of the a first general life group financial security credit union bank savings trust "
    "company centre center office commercial national".split()
)
MIN_BRANCHES = 2
MIN_AGENTS = 4
LONG_BRAND = 5


def public_key(name: str) -> str:
    """A name without legal suffixes or places. Everything else must match exactly."""
    # Listed names can end in a state or country, such as "Example Corp /DE/".
    words = core_name(re.sub(r"/.*", "", name)).split()
    return " ".join(w for w in words if w not in PLACE_WORDS)


def finance_brands(finance_names: Iterable[str], vertical_names: Iterable[str]) -> set[str]:
    """Names of banks and insurers with several listings.

    Either several of their own, such as branches, or many in the vertical, such as an insurer's
    agents.
    """
    listed = [words for name in set(finance_names) if (words := _distinctive(name))]
    leading = Counter(words[0] for words in listed)
    branches = {word for word, n in leading.items() if n >= MIN_BRANCHES and len(word) > 1}
    in_vertical = Counter(word for name in vertical_names for word in set(_distinctive(name)))
    agents = {
        word
        for words in listed
        for word in words
        if len(word) >= LONG_BRAND and in_vertical[word] >= MIN_AGENTS
    }
    return branches | agents


def classify(
    businesses: Sequence[tuple[str, int | None]],
    criteria: Criteria,
    brands: set[str],
    public: set[str],
) -> list[Fit]:
    """Classify (name, smallest number of employees) pairs, given largest first."""
    seen: dict[str, str] = {}
    fits = []
    for name, employees in businesses:
        fit = _entity(name, criteria, brands)
        key = " ".join(_distinctive(name))
        if fit is None and key and key in seen:
            fit = Fit(
                classification=Classification.NON_TARGET,
                reason=f"Probably another listing of {seen[key]}",
                hidden_by=HiddenBy.DUPLICATES,
            )
        elif key:
            seen.setdefault(key, name)
        fits.append(fit or _size_and_doubts(name, employees, criteria, public))
    return fits


def overruled(classification: Classification) -> Fit:
    hidden_by = {
        Classification.LARGE: HiddenBy.INSTITUTIONS,
        Classification.NON_TARGET: HiddenBy.NON_TARGETS,
    }
    return Fit(
        classification=classification,
        reason="Classified by you",
        hidden_by=hidden_by.get(classification),
    )


def _entity(name: str, criteria: Criteria, brands: set[str]) -> Fit | None:
    if term := _term(name, criteria.non_target_terms):
        return Fit(
            classification=Classification.NON_TARGET,
            reason=f"The name includes “{term}”",
            hidden_by=HiddenBy.NON_TARGETS,
        )
    words = _distinctive(name)
    for brand in brands:
        # Short brands, such as initials, only count at the start of a name.
        candidates = words if len(brand) >= LONG_BRAND else words[:1]
        if any(word in (brand, brand.removesuffix("s")) for word in candidates):
            return Fit(
                classification=Classification.NON_TARGET,
                reason=f"Shares the name “{brand}” with banks or insurers in the directory",
                hidden_by=HiddenBy.NON_TARGETS,
            )
    return None


def _size_and_doubts(name: str, employees: int | None, criteria: Criteria, public: set[str]) -> Fit:
    key = public_key(name)
    in_canada = "canada" in core_name(name).split()
    # One shared word is often a coincidence.
    if key in public and (in_canada or len(key.split()) > 1):
        return Fit(
            classification=Classification.LARGE,
            reason="Has the same name as a stock market company",
            hidden_by=HiddenBy.CHAINS,
        )
    if term := _term(name, criteria.institution_terms):
        return Fit(
            classification=Classification.LARGE,
            reason=f"The name includes “{term}”",
            hidden_by=HiddenBy.INSTITUTIONS,
        )
    if employees is not None and employees > criteria.ideal_max_employees:
        return Fit(
            classification=Classification.LARGE,
            reason=f"More than {criteria.ideal_max_employees} employees",
            hidden_by=HiddenBy.INSTITUTIONS,
        )
    doubt = None
    if employees is None:
        doubt = "The directory does not state its size"
    elif key in public:
        doubt = "Shares its name with a stock market company"
    elif in_canada:
        doubt = "May be the Canadian arm of a larger company"
    elif term := _term(name, criteria.review_terms):
        doubt = f"The name includes “{term}”, so it may be another kind of business"
    elif criteria.expected_terms and not any(
        term in name.lower() for term in criteria.expected_terms
    ):
        doubt = "The name does not show that it belongs in this vertical"
    if doubt:
        return Fit(classification=Classification.NEEDS_REVIEW, reason=doubt)
    return Fit(classification=Classification.TARGET, reason="Nothing in the directory rules it out")


def _distinctive(name: str) -> list[str]:
    return [w for w in core_name(name).split() if w not in COMMON_WORDS]


def _term(name: str, terms: list[str]) -> str | None:
    text = " ".join(re.sub(r"[^a-z0-9 ]", " ", re.sub(r"['’.?]", "", name.lower())).split())
    return next((t for t in terms if re.search(rf"\b{re.escape(t)}\b", text)), None)
