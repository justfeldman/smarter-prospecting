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
- **Preview:** `preview/` builds the app as one page that needs no server.

## Not built yet

Outbound stages 4 to 6, Templates, Resources, reading ads or posts by machine, an activity log,
sign-in and hosting.

## Data model

Version 3, in SQLite at `data/prospects.db`. Types: `src/data/model.ts`. Tables and migrations:
`src/data/store.ts`. To change a stored shape, add a migration at the end; never edit a released one.

Everything points at `Company.id`, which comes from the website address. Version 3 added `checks`,
`answers` and `pipeline`, and moved from one city to Canada. Companies saved before that are kept as
type "Other". `docs/PLATFORM-BRIEF.md` plans the hosted database that will take over, with an import
written for version 2: bring its table of fields up to date before using it.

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
src/app/                routes and server actions only
src/components/, lib/   shared interface parts, industries
```

## Run and check

`npm install`, `npm run build`, `npm start`, then http://localhost:3100. Before committing:
`npm run check` and `npm run build`, and look at changed pages at desktop width and 390px.

## Known limits

- An ad tag shows that ads are tracked, not that they run now. Tags can be hidden.
- Only businesses with a physical place are in the source, so online-only brands are missing.
- One business is one website. A franchise that shares a site counts as one, and a brand with two
  sites counts as two.
- Many sites name nobody with a job title. Some of the people found are not staff. Confirm a name.
- News comes only from the company's own site.

## Next session

**Validate, then Write.** Check 20 high-priority companies in the Meta Ad Library, answer the first
question on each card, and compare. If fewer than half run ads, change the weights before building
more. Then Outbound stage 4: a personal draft for each of the top 10, built from the card's evidence.
