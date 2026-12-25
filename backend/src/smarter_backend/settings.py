import os


def database_url() -> str:
    try:
        return os.environ["DATABASE_URL"]
    except KeyError:
        raise SystemExit("DATABASE_URL is not set. Copy .env.example to .env first.") from None
