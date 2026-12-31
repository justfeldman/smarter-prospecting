# Smarter Prospecting

Commercial business development intelligence platform for bankers. It helps them find,
research, qualify and contact business prospects.

Read `docs/ARCHITECTURE.md` before structural changes: it holds the data models, research
engine design, open decisions and milestones.

## Hard rules

- **Bundled data is fictional.** No real companies, people or banks in the repository. Sample
  websites use the `.example` domain. Users may add real companies at runtime; research on them uses
  public sources only.
- **Never invent findings.** Every finding cites collected evidence. A source that could not be read
  is reported as such, never as "nothing found". Missing dates stay missing.
- Fictional companies must never trigger a web request: the name could match a real business.
- Do not connect to external business systems or ingest confidential information.
- Build one milestone at a time. Do not start the next without the user's go-ahead.
- Keep `frontend/`, `backend/`, `research/`, `ai/` and `database/` separate. The frontend talks
  only to the backend API. `research/` and `ai/` never write to the database.
- No secrets in the repository or in frontend code.

## Stack

- `frontend/`: Next.js (App Router), TypeScript, Tailwind CSS.
- `backend/` (FastAPI, worker), `research/`, `ai/`: Python packages in one uv workspace.
- `ios/`: NextCall, a separate product: an iPhone calling app (SwiftUI) over the `CallQueueCore` Swift
  package. It has its own lists; never feed it Smarter Prospecting data.
- `bd/`: Prospect Map, a separate product: the outreach app that finds and contacts buyers of video ad creative (Next.js and
  PostgreSQL, which runs inside the app). It has its own data; never feed it Smarter Prospecting data. Read
  `bd/docs/HANDOFF.md` first and update it at the end of a session.
- `sales/`: Sales board, a separate product: the team's hosted lead finder and sales pipeline (Next.js on Vercel, Supabase). It
  has its own data; never feed it Smarter Prospecting data. Read `sales/README.md` first.
- `database/migrations/`: PostgreSQL, plain SQL. Never edit an applied migration; add a new one.

## Commands

See `README.md` for starting everything. From the repository root:

```bash
uv run pytest      # backend tests need TEST_DATABASE_URL, an empty scratch database
uv run mypy
uv run ruff check . && uv run ruff format --check .
```

In `frontend/`:

```bash
npm run check      # lint, types and unit tests
npm run build
```

In `bd/`, run `npm run check` and `npm run build`. With `PLATFORM_TEST_DATABASE_URL`, an empty scratch
database, its tests run on a PostgreSQL server too.

In `sales/`, run `npm run check` and `npm run build`. `npm run demo` starts it without any account.

For `ios/`, run `swift test --package-path ios/CallQueueCore`. The app itself needs Xcode; the iOS
workflow builds it and runs the practice loop on every push.

Run all of these before committing. Check UI changes at desktop width and at 390px.

## Python conventions

- `research/` collects and never interprets. `ai/` interprets and never fetches.
- All SQL lives in `backend/src/smarter_backend/repository.py`.
- Collectors raise `SourceUnavailable`, `NotConfigured` or `NotApplicable`; an empty list means the
  source was read and had nothing.
- Fetch user-supplied addresses only through `PublicWebFetcher`.
- `contracts.py` and `frontend/src/types/research.ts` describe the same API. Change them together.

## Frontend conventions

- `src/app` holds routes only: load data, compose components.
- Pages get data through `dataSource` in `src/lib/data`; browser code calls the backend through
  `src/lib/research-api.ts`. Never import from `src/lib/data/mock` anywhere else.
- Label inferences as ours. Never mix them with what a source reported.
- Company facts can be null. Show that they are not known.
- `src/types` is the future API contract. Money is whole US dollars. Dates are ISO strings.
- Calculate ratios in `src/lib/metrics.ts`. Do not store them in data.
- Components are server components unless they need state or browser APIs.
- Do not read the current time while rendering. Use the `asOf` date from the data source.
- `cacheComponents` is on: every dynamic route segment needs a `loading.tsx` (or Suspense) and, where
  the values are known, `generateStaticParams`. `npm run dev` reports it in the console if missing.

## Design system

- Tokens live in `src/app/globals.css`. Use them (`bg-surface`, `text-muted`), not raw colours.
- Reuse `src/components/ui` before adding a component.
- Status is never shown by colour alone. Numbers in columns use `tabular-nums`.
- Dense but calm: hairline borders, no decorative shadows or gradients.
- Tables become stacked rows on phones. No horizontal page scrolling.
- Controls that do nothing are not allowed. Unbuilt sections use `PlannedModule`.
- Label estimated figures as estimated and show their source.

## iPhone conventions

- Rules live in `CallQueueCore`; `ios/NextCall` only speaks, listens, dials and draws.
- Never dial without a clear "call". Practice companies are never dialled.
- Prospect lists are never committed. `ios/.gitignore` blocks spreadsheets.
- Speech is recognised on the iPhone only.

## Decision log

| Date | Decision |
|---|---|
| 2026-12-25 | One repo with separate top-level folders per layer |
| 2026-12-25 | Company facts and Prospect pipeline state are separate models |
| 2026-12-25 | Workspace sections are nested routes under `/prospects/[slug]` |
| 2026-12-25 | REST plus server-sent events for research progress |
| 2026-12-25 | PostgreSQL is the job queue; the worker is a separate process |
| 2026-12-25 | Brave Search behind a provider interface; analysis by fixed rules until an AI provider is chosen |
| 2026-12-25 | The schema assumes a single team |
| 2026-12-25 | Verticals (territories), leads (directory entries) and prospects (chosen) are separate |
| 2026-12-25 | Leads come from open business directories |
| 2026-12-25 | News is read in bulk and matched to every company; sites that refuse robots are left alone |
| 2026-12-25 | Leads are classified by rules when read, hidden but never deleted; a person's choice wins |
| 2026-12-25 | Ownership is a company fact, stored apart from lead classification; it never hides a lead |
| 2026-12-25 | Independent needs a statement about ownership; finding no parent is Unknown |
| 2026-12-25 | `reasons_to_call` in the database is the only definition of a reason to call |
| 2026-12-27 | NextCall is a separate product with its own lists, stored on the iPhone; sentences are read by fixed rules |
| 2026-12-28 | Prospect Map is a separate product in `bd/`: map as homepage, one record per company, Today's 100 shared with Outbound |
| 2026-12-28 | Prospect Map research reads company websites by fixed rules; `Researcher` is where an AI plugs in |
| 2026-12-28 | A hosted platform database is planned in `bd/docs/PLATFORM-BRIEF.md`; a company is not a client |
| 2026-12-28 | Prospect Map moved from AI consulting in one city to video ad creative across Canada, from Overture Maps |
| 2026-12-28 | Fit is scored by fixed rules on five questions; a person's answer replaces the estimate |
| 2026-12-28 | The platform database is PostgreSQL in `bd/platform/`, built beside Prospect Map; its pages move over in Milestone 2 |
| 2026-12-28 | Prospect Map's pages use the platform database, which runs inside the app (PGlite) unless a server is named |
| 2026-12-29 | Prospect Map covers Canada, Australia and the United States, one at a time on the map; rules per country are in `bd/src/lib/countries.ts` |
| 2026-12-29 | Prospect Map logs outreach, colours pins by it, and sends one approved email at a time from the user's own Gmail |
| 2026-12-29 | Prospect Map's campaign sends at most 50 emails a day, after one approval for each batch |
| 2026-12-29 | Prospect Map grows into an industry map: plan and decisions in `bd/docs/INDUSTRY-MAP.md` |
| 2026-12-29 | Prospect Map's engine opens regions and picks companies by itself, by counting; a person approves every email |
| 2026-12-29 | The United States is opened state by state, California first |
| 2026-12-29 | Prospect Map accounts are optional; each user's connections are files on the app's computer, never in the database |
| 2026-12-29 | Prospect Map news comes from trade feeds and GDELT, matched by rules; it suggests emails and a person sends them |
| 2026-12-29 | Prospect Map queues Instagram accounts for a person to look at; it never reads Instagram itself |
| 2026-12-29 | Prospect Map's check-in reads a sentence by fixed rules, and a person confirms before it is saved |
| 2026-12-29 | Prospect Map writes Instagram messages; a person sends each one by hand |
| 2026-12-29 | Prospect Map drafts LinkedIn messages by fixed rules; a person approves and sends each one, and it never reads LinkedIn |
| 2026-12-29 | Prospect Map's phone view is `/go` in the same app and database, not a separate product |
| 2026-12-29 | Prospect Map's Next Call dials the To do list in turn, in working hours there; a person says how each call went |
| 2026-12-30 | Prospect Map's phone view starts on Near me: places, one list and feedback; a location is never stored |
| 2026-12-30 | Prospect Map's Spotlight ranks by fixed, visible points; a visit is logged as its own kind |
| 2026-12-30 | Prospect Map gets no new features until its first 20 real prospect interactions are logged |
| 2026-12-30 | Prospect Map is for outreach: Find, Reach out, Pipeline, Performance; the rest works in the background. This replaces the freeze above |
| 2026-12-30 | Prospect Map's record is the individual prospect; a campaign is a group of them. A conversation and a written reply are counted apart |
| 2026-12-30 | Prospect Map v1 (`bd/v1/`) is a light version for testing beside the full app: two screens in one file, with its own saved data |
| 2026-12-29 | Prospect Map's shared copy is one container with the database inside, planned on Render |
| 2026-12-31 | Sales board (`sales/`) is a separate product: finds leads in OpenStreetMap, reads their websites by fixed rules, and puts them on a kanban |
| 2026-12-31 | The kanban is the Sales board's whole front end: no other pages; a person says what happened and the card moves |
| 2026-12-31 | The Sales board has two more views, Emails and Learning: Claude may draft, a person approves and sends each email |
| 2026-12-31 | The Sales board ranks leads by counted outcomes, from 10 on; a lesson joins the playbook only when a person accepts it |
| 2026-12-31 | Each business we sell for gets its own board and database; banking is never mixed into this one |
| 2026-12-31 | The Sales board's rules live in the database: only the team reads or changes leads, and the server holds no secret key |
| 2026-12-25 | Light theme only for now; in-house charts until Peer Analysis |

@frontend/AGENTS.md
