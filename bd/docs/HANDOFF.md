# Handoff

Read this first, then `README.md`. Update this file at the end of every session.

## What works

- **Map:** about 50,000 Canadian businesses. Filter by type, province, locations, fit, status and
  contact details. Clicking a pin opens the company card.
- **Company card:** `CompanyProfile`, with four tabs, on the map and at `/companies/[id]`.
- **Fit:** a check of the home page, up to 200 companies at a time, scored on five questions.
- **Status:** six statuses and a follow-up date for each company.
- **Dashboard:** counts by type, priority and status, and follow-ups due.
- **Research:** reads up to 6 pages of a company's website for contacts, news and refusals of email.
- **Outbound:** stages 1 (Source), 2 (Research) and 3 (Rank, the top 10).
- **Platform, Milestone 1:** the shared PostgreSQL database and its API, in `platform/`. See
  `BACKEND_ARCHITECTURE.md`. No page uses it yet.
- **Preview:** `preview/` builds the app as one page that needs no server.

## Not built yet

Outbound stages 4 to 6, Templates, Resources, reading ads or posts by machine, an activity log,
sign-in and hosting. In the platform: opportunities, engagements, projects, automation systems and
campaigns are tables only.

## Data model

Version 3, in SQLite at `data/prospects.db`. Types: `src/data/model.ts`. Tables and migrations:
`src/data/store.ts`. To change a stored shape, add a migration at the end; never edit a released one.

Everything points at `Company.id`, which comes from the website address. Version 3 added `checks`,
`answers` and `pipeline`, and moved from one city to Canada. Companies saved before that are kept as
type "Other". The platform database will take over: see below.

## Rules

- The map stays clean. It writes only to lists and to the company record.
- Points come only from `features/fit/score.ts`, and each one shows its evidence.
- Instagram, TikTok, LinkedIn and the Meta Ad Library are links. Their terms do not allow reading by
  machine.
- Today's 100 feeds Outbound. Only the top 10 get personal emails.
- Every fact has a source. Our own reading is labelled. "Could not be read" is not "nothing found".
- What the user changed or removed survives new research.
- Nothing is sent without the user approving it. CASL checks come before any sending: a stated
  refusal (`refusesEmail`) always blocks, and a published address is not consent by itself.
- Web pages are read only through `Web` in `features/research/web.ts`: public addresses, robots.txt,
  one request a second. A site that refuses is left alone.
- No real company, person or list in this repository. It is public.

## Where things are

```
src/data/               model, storage, the directory (Overture Maps)
src/features/map/       map, filters
src/features/companies/ the shared record, tables, call list export
src/features/fit/       evidence, score, the five questions
src/features/pipeline/  statuses
src/features/dashboard/ counts
src/features/research/  reading websites; `Researcher` in runner.ts is where an AI plugs in
platform/               the shared database: migrations, API code, seed, import
src/app/                routes and server actions only
src/components/, lib/   shared interface parts, industries
```

## Run and check

`npm install`, `npm run build`, `npm start`, then http://localhost:3100. Before committing:
`npm run check` and `npm run build`, and look at changed pages at desktop width and 390px.

## The platform database

It needs PostgreSQL 16. `docker compose up -d` in this folder starts one on this computer. Then put
two lines in `.env.local`, and give the commands the same settings:

```bash
export PLATFORM_DATABASE_URL=postgres://platform:platform@127.0.0.1:5433/platform
```

```bash
export PLATFORM_LOCAL_USER=owner@platform.example
```

| Command | Does |
|---|---|
| `npm run platform:up` | Adds what is missing. Safe to repeat |
| `npm run platform:seed` | A made-up "Sample organization". Safe to repeat |
| `npm run platform:import -- data/prospects.db "My business"` | Real businesses whose site was read, or that you saved. Safe to repeat |
| `npm run platform:growth` | Counts for each organization |
| `npm run platform:down` | Takes everything back. Refuses while there is data, unless `-- --delete-data` |
| `npx tsc --noEmit` | Types |

Tests need `PLATFORM_TEST_DATABASE_URL`, a second, empty database: it is wiped on every run. Without
it the platform tests are reported as skipped.

The user of the import joins "My business" only. To see the samples through the API, set
`PLATFORM_LOCAL_USER=sample.user@platform.example`.

### API shapes

JSON in and out, defined in `platform/schemas.ts`. Refusals are
`{ "error": { "code", "message", ... } }` with 401, 403, 404, 409, 415 or 422. Somebody in several
organizations picks one with the header `x-organization-id`.

| Route under `/api/platform` | Takes | Gives |
|---|---|---|
| `GET companies` | `search`, `segment`, `province`, `relationship`, `status`, `limit`, `offset` | `{ items: Company[], total, limit, offset }` |
| `POST companies` | `CompanyCreate` | `CompanyDetail`. 409 `company_exists` with `companyId` for a known website |
| `GET companies/:id` | | `CompanyDetail`: company, `relationships`, `contacts`, `lists` |
| `PATCH companies/:id` | `CompanyUpdate`, with `relationship` or `deleted` | `CompanyDetail` |
| `GET companies/:id/contacts` | | `{ items: Contact[] }` |
| `POST companies/:id/contacts`, `PATCH contacts/:id` | `ContactCreate`, `ContactUpdate` | `Contact`, with all CASL evidence |
| `GET prospect-lists?date=` | | `ProspectList` with `entries` |
| `POST prospect-lists` | `{ type: "daily", listDate }` or `{ type: "custom", name }` | `ProspectList`, the existing one if there is one |
| `POST prospect-lists/:id/entries` | `{ companyId, isTop10Selected?, rank? }` | `ProspectList`. 409 `list_full`, `top_full`, `already_in_list` |
| `PATCH`, `DELETE prospect-lists/:id/entries/:companyId` | `{ isTop10Selected, rank? }` | `ProspectList` |

### Gaps for Milestone 2

- The map knows a company by its website id; the platform by a UUID. `company_identifiers` with
  source `prospect-map` joins them, but the API does not search by it yet.
- The API gives no research, facts, score, answers or notes, which the company card shows.
- There is no route that gives all of a user's lists.
- The import copies one way. Until pages use the platform, their changes arrive with the next import.
- There is no sign-in, so it cannot be hosted yet.

There is no `docs/PROJECT_CONTRACT.md`. The rules followed are those in the root `CLAUDE.md` and the
Milestone 1 brief: no page, map or card was changed, no second company or client table, no
`canEmail`, no mocked integration.

## Known limits

- An ad tag shows that ads are tracked, not that they run now. Tags can be hidden.
- Only businesses with a physical place are in the source, so online-only brands are missing.
- One business is one website. A franchise that shares a site counts as one, and a brand with two
  sites counts as two.
- Many sites name nobody with a job title. Some of the people found are not staff. Confirm a name.
- News comes only from the company's own site.

## Next session

**Milestone 2: connect the existing Prospecting Map and company card to the platform API.** Done when
a status, contact or list changed on the card is in PostgreSQL and survives deleting
`data/prospects.db`. Close the gaps above first.

Still worth doing before any email is written: check 20 high-priority companies in the Meta Ad
Library, answer the first question on each card, and change the weights if fewer than half run ads.
