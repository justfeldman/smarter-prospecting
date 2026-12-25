# Smarter Prospecting

Commercial business development intelligence platform for bankers. It helps them find,
research, qualify and contact business prospects.

Read `docs/ARCHITECTURE.md` before structural changes: it holds the data models, research
engine design, open decisions and milestones.

## Hard rules

- **Fictional data only.** No real companies, people or banks. Websites use the `.example` domain.
- Do not connect to external business systems or ingest confidential information.
- Build one milestone at a time. Do not start the next without the user's go-ahead.
- Keep `frontend/`, `backend/`, `research/`, `ai/` and `database/` separate. The frontend talks
  only to the backend API. `research/` and `ai/` never write to the database.
- No secrets in the repository or in frontend code.

## Stack

Next.js (App Router), TypeScript, Tailwind CSS in `frontend/`. Planned: Python with FastAPI,
PostgreSQL, a provider-neutral AI layer. The other folders hold only a README so far.

## Commands (run in `frontend/`)

```bash
npm run dev        # http://localhost:3000
npm run check      # lint, types and unit tests
npm run build
```

Run `npm run check` and `npm run build` before committing. Check UI changes at desktop width
and at 390px.

## Frontend conventions

- `src/app` holds routes only: load data, compose components.
- Pages get data through `dataSource` in `src/lib/data`. Never import from `src/lib/data/mock`
  anywhere else.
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

## Decision log

| Date | Decision |
|---|---|
| 2026-12-25 | One repo with separate top-level folders per layer |
| 2026-12-25 | Company facts and Prospect pipeline state are separate models |
| 2026-12-25 | Workspace sections are nested routes under `/prospects/[slug]` |
| 2026-12-25 | REST plus server-sent events for research progress |
| 2026-12-25 | Light theme only for now; in-house charts until Peer Analysis |

@frontend/AGENTS.md
