"""Applies the SQL files in database/migrations, in order, once each."""

from pathlib import Path

import psycopg

from smarter_backend.settings import database_url

MIGRATIONS = Path(__file__).parents[3] / "database" / "migrations"


def migrate(url: str) -> list[str]:
    files = sorted(MIGRATIONS.glob("*.sql"))
    if not files:
        raise RuntimeError(f"No migrations found in {MIGRATIONS}")
    applied = []
    with psycopg.connect(url) as conn:
        conn.execute("SELECT pg_advisory_xact_lock(727001)")
        conn.execute("CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY)")
        done = {row[0] for row in conn.execute("SELECT name FROM schema_migrations")}
        for file in files:
            if file.name not in done:
                conn.execute(file.read_bytes())
                conn.execute("INSERT INTO schema_migrations VALUES (%s)", (file.name,))
                applied.append(file.name)
    return applied


def main() -> None:
    applied = migrate(database_url())
    print(f"Applied: {', '.join(applied)}" if applied else "Already up to date")
