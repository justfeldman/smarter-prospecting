"""Names of companies listed on a US stock market, from the SEC's public list."""

from smarter_research.collectors.base import SourceUnavailable
from smarter_research.collectors.edgar import TICKERS_URL
from smarter_research.http import PublicWebFetcher


def fetch_names(fetcher: PublicWebFetcher | None = None) -> list[str]:
    response = (fetcher or PublicWebFetcher()).get(TICKERS_URL)
    if not response.is_success:
        raise SourceUnavailable(f"The SEC company list answered with HTTP {response.status_code}")
    try:
        return [str(entry["title"]) for entry in response.json().values()]
    except (ValueError, KeyError, TypeError, AttributeError) as error:
        raise SourceUnavailable("The SEC company list has an unexpected format") from error
