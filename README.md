# Smarter Prospecting

Business development intelligence for commercial bankers. It ships with ten fictional companies,
and can research real ones from public sources.

## Run it

You need Node.js 22, [uv](https://docs.astral.sh/uv/) and Docker (or your own PostgreSQL 16).

Once:

```bash
cp .env.example .env
docker compose up -d db
uv sync
uv run --env-file .env smarter-migrate
cd frontend && npm install
```

Then, each in its own terminal:

```bash
uv run --env-file .env smarter-api
```

```bash
uv run --env-file .env smarter-worker
```

```bash
cd frontend && npm run dev
```

Open http://localhost:3000. The worker loads the City of Mississauga Business Directory on its first
start; then use **Lead Finder** to choose businesses in each vertical, and **Research Company** on
the ones you pursue. Marking a lead "Being worked" keeps it out of your way.

**Check ownership** in Lead Finder looks up who owns the companies in a vertical. It reads each
website slowly on purpose, so a full vertical takes a while; you can keep working meanwhile.

There is no sign-in yet, so the API only listens on your own machine. Do not expose it.

## Sources

The business directory, news, company websites, the GLEIF register and SEC filings work without keys.
The worker reads news every 15 minutes and matches it to every company in your verticals. Its first
start reads 30 days of past news in about 5 minutes on a fast connection, a download of about 4 GB; lower
`NEWS_HISTORY_DAYS` in `.env` to read less. For wider web search, set `BRAVE_SEARCH_API_KEY`. Set
`RESEARCH_USER_AGENT` to include a contact address, which SEC EDGAR asks for. Restart the API and
worker after changing `.env`.

To try the engine alone:

```bash
uv run python -m smarter_research "Company name" --website company.com --ticker ABC
```

## Prospect Map, the BD app for video ad creative

A separate product in `bd/`, with its own data. See `bd/README.md`.

## NextCall, the iPhone calling app

See [ios/README.md](ios/README.md).

See [the architecture](docs/ARCHITECTURE.md) and [CLAUDE.md](CLAUDE.md) for conventions.
