import os


def database_url() -> str:
    try:
        return os.environ["DATABASE_URL"]
    except KeyError:
        raise SystemExit("DATABASE_URL is not set. Copy .env.example to .env first.") from None


def news_history_days() -> int:
    """How far back to read when a news source is new. Later reads continue from there."""
    return min(int(os.environ.get("NEWS_HISTORY_DAYS") or 30), 180)
