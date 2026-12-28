# Handoff

Read this first, then `README.md`. Update this file at the end of every session.

## What works

- **Map:** find, filter and pick businesses. Clicking one opens its record. No campaign tools here.
- **Company record:** one component, `CompanyProfile`, on the map and at `/companies/[id]`: directory
  facts, contacts, research, notes and lists.
- **Research:** reads up to 8 pages of a company's own website by fixed rules. Every finding keeps
  its page. The queue is in the database and continues after a restart.
- **Contacts:** decision-makers, or everyone. People can be added, corrected and removed.
- **Outbound:** stages 1 (Source) and 2 (Research).

## Not built yet

Outbound stages 3 to 6, statuses and next steps, Templates, Resources, Analytics, sign-in and hosting.

## Data model

Version 2, in SQLite at `data/prospects.db`. Types: `src/data/model.ts`. Tables and migrations:
`src/data/store.ts`. To change a stored shape, add a migration at the end; never edit a released one.

Everything points at `Company.id`. Statuses, drafts and activities get their tables when a stage uses
them. `docs/PLATFORM-BRIEF.md` plans the hosted database that will take over, with an import from
this one. Do not build the same table in both places.

## Rules

- The map stays clean. It writes only to lists and to the company record.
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
src/data/               model, storage, the city directory
src/features/map/       map, filters
src/features/companies/ the shared record, tables, call list export
src/features/research/  reading websites; `Researcher` in runner.ts is where an AI plugs in
src/app/                routes and server actions only
src/components/, lib/   shared interface parts, industries
```

## Run and check

`npm install`, `npm run build`, `npm start`, then http://localhost:3100. Before committing:
`npm run check` and `npm run build`, and look at changed pages at desktop width and 390px.

## Known limits

- About three in four listed websites can be read. About one in five of those names somebody with
  a job title. For the rest, call and ask, or add the person by hand.
- Large groups list their head office executives, who are seldom the right contact here.
- In a check of 100 unseen companies, about 6% of people found were not staff. The causes found were
  fixed, but expect a few, and confirm a name before using it.
- News comes only from the company's own site. Other news is a link to a search.

## Next session

**Outbound stage 3, Rank.** Score today's researched companies with rules the user can read, show why
each scored as it did, and let the user choose the final 10. Done when 10 are chosen, the choice
survives a restart, and a company that refuses email cannot be chosen for email.
