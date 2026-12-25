"""Why a development might matter to a commercial banker.

These are inferences, not facts about the company, and must always be shown as such.
"""

from smarter_ai.schema import Category

POSSIBLE_RELEVANCE = {
    Category.ACQUISITION: "Acquisition financing, and bringing accounts together afterwards.",
    Category.OWNERSHIP: "Buyout or succession financing. New owners often review their bank.",
    Category.EXPANSION: "Capital spending, equipment or property financing, and working capital.",
    Category.CONTRACT: "Working capital to deliver new business.",
    Category.FINANCING: "Borrowing needs are changing. Ask about terms and timing.",
    Category.LEADERSHIP: "A new decision maker may be open to an introduction.",
    Category.RISK: "Look into this before making contact.",
}
