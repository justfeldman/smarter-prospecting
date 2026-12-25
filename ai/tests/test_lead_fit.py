import pytest
from smarter_ai.lead_fit import (
    Classification,
    Criteria,
    HiddenBy,
    classify,
    finance_brands,
    public_key,
)

CRITERIA = Criteria(
    ideal_min_employees=10,
    ideal_max_employees=99,
    expected_terms=["insurance", "brokers"],
    non_target_terms=["insurance company", "law"],
    institution_terms=["reit"],
    review_terms=["realty"],
)
BRANDS = finance_brands(
    ["Zenbank Main St", "Zenbank Airport", "Orvo Bank", "Orvo Trust", "Solo Insurance", "Q Bank"],
    [],
)
PUBLIC = {
    public_key("Fluxor Inc"),
    public_key("Halden Software, Inc."),
    public_key("Ridgestone Inc /DE/"),
}


@pytest.mark.parametrize(
    ("name", "employees", "classification", "hidden_by"),
    [
        ("Acme Insurance Brokers", 20, Classification.TARGET, None),
        ("Acme Insurance", 1, Classification.TARGET, None),
        ("Acme Insurance", 100, Classification.LARGE, HiddenBy.INSTITUTIONS),
        ("Acme REIT", 5, Classification.LARGE, HiddenBy.INSTITUTIONS),
        ("Acme Insurance Company", 20, Classification.NON_TARGET, HiddenBy.NON_TARGETS),
        ("Lawson Insurance", 20, Classification.TARGET, None),  # Whole words only.
        ("Pat Smith - Zenbank Insurance", 5, Classification.NON_TARGET, HiddenBy.NON_TARGETS),
        ("Orvo Insurance", 5, Classification.NON_TARGET, HiddenBy.NON_TARGETS),
        ("Pat Orvo Insurance", 5, Classification.TARGET, None),
        ("Solo Brokers", 5, Classification.TARGET, None),  # One listing is not a network.
        ("Halden Software Canada", 20, Classification.LARGE, HiddenBy.CHAINS),
        ("Ridgestone Insurance Brokers", 5, Classification.TARGET, None),  # Only part matches.
        ("Fluxor Canada", 20, Classification.LARGE, HiddenBy.CHAINS),
        ("Fluxor Insurance", 20, Classification.TARGET, None),
        ("Fluxor", 20, Classification.NEEDS_REVIEW, None),
        ("Acmeinsurance", 20, Classification.TARGET, None),
        ("Acme Insurance Canada", 20, Classification.NEEDS_REVIEW, None),
        ("Acme Realty Insurance", 20, Classification.NEEDS_REVIEW, None),
        ("Acme", 20, Classification.NEEDS_REVIEW, None),
        ("Acme Insurance", None, Classification.NEEDS_REVIEW, None),
    ],
)
def test_classification(
    name: str, employees: int | None, classification: Classification, hidden_by: HiddenBy | None
) -> None:
    (fit,) = classify([(name, employees)], CRITERIA, BRANDS, PUBLIC)
    assert (fit.classification, fit.hidden_by) == (classification, hidden_by)
    assert fit.reason


def test_the_largest_listing_of_a_business_is_kept() -> None:
    kept, copy, other, nameless = classify(
        [
            ("Acme Insurance Brokers Ltd.", 20),
            ("ACME Insurance", 5),
            ("Bolt Insurance", 5),
            ("The Insurance Group", 5),
        ],
        CRITERIA,
        set(),
        set(),
    )
    assert (kept.hidden_by, other.hidden_by, nameless.hidden_by) == (None, None, None)
    assert copy.hidden_by is HiddenBy.DUPLICATES
    assert "Acme Insurance Brokers Ltd." in copy.reason


def test_an_insurers_agents_are_recognised() -> None:
    agents = [f"{person} Zenith Insurance" for person in ("Ana", "Bo", "Cy", "Di")]
    brands = finance_brands(["Pat Lee - Zenith Insurance"], [*agents, "Computer A", "Computer B"])
    assert brands == {"zenith"}
