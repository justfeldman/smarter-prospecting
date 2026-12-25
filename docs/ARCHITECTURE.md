# Architecture

Status: agreed direction for milestone 1. Items under [Open decisions](#open-decisions) are not settled.

## 1. System overview

```mermaid
flowchart LR
  UI["frontend/<br/>Next.js"] -->|"REST + SSE"| API["backend/<br/>FastAPI"]
  API --> DB[("database/<br/>PostgreSQL")]
  API -->|"enqueue run"| ENG["research/<br/>engine + scrapers"]
  ENG -->|"evidence"| AI["ai/<br/>provider adapters"]
  AI -->|"structured findings"| ENG
  ENG -->|"findings, progress"| API
```

| Part | Owns | Must not |
|---|---|---|
| `frontend/` | Presentation, navigation, display formatting | Hold secrets, call AI providers, scrape, or query PostgreSQL |
| `backend/` | HTTP API, auth, validation, persistence, starting research runs | Contain scraping logic or prompts |
| `research/` | Collecting public sources, normalising them into evidence, reporting progress | Write to PostgreSQL or know about HTTP routes |
| `ai/` | Provider interface, prompts, structured output validation | Fetch web pages or write to PostgreSQL |
| `database/` | Schema and migrations | Contain business rules |

Only the backend crosses these boundaries. `research/` and `ai/` are Python packages
with typed inputs and outputs, so each can be tested without the others.

## 2. Folder structure

```
smarter-prospecting/
├── CLAUDE.md               Project instructions and decision log
├── docs/ARCHITECTURE.md    This document
├── frontend/
│   └── src/
│       ├── app/            Routes only: load data, compose components
│       ├── components/
│       │   ├── ui/         Design system: no knowledge of prospects
│       │   ├── layout/     App shell and navigation
│       │   ├── dashboard/  Feature components, one folder per area
│       │   ├── prospects/
│       │   └── workspace/
│       ├── lib/
│       │   ├── data/       Data-source interface, and the mock behind it
│       │   ├── metrics.ts  Ratio calculations (pure, tested)
│       │   └── format.ts   Money, percent and date display
│       └── types/          Domain model = the future API contract
├── backend/                Planned: API
├── research/               Planned: engine
├── ai/                     Planned: AI layer
└── database/               Planned: migrations
```

## 3. Data models

The central split: a **Company** is a set of researched facts, a **Prospect** is our
relationship with it. Re-running research can replace company facts and can never
overwrite pipeline stage, owner or next step.

| Model | Purpose | Key fields | Status |
|---|---|---|---|
| Company | Researched profile | name, industry, headquarters, ownership, website, primary bank | Built |
| FinancialPeriod | One fiscal year | revenue, EBITDA, debt, cash, interest expense, employees | Built |
| Prospect | Pipeline state | company, stage, fit score, owner, next step | Built |
| Signal | Dated event worth acting on | company, type, headline, date, provenance | Built |
| Provenance | Where a fact came from | source, retrieved date, confidence, estimated or reported | Built |
| ResearchRun | One execution of the engine | company, status, step progress, started, finished, error | Milestone 2 |
| Finding | One claim from a run | run, category, statement, provenance, evidence | Milestone 2 |
| Evidence | Captured source material | URL, retrieved date, excerpt, content hash | Milestone 2 |
| PeerSet / PeerMetric | Comparable companies | company, peers, metric, median, percentile | Milestone 3 |
| Qualification | Explains the fit score | criterion, weight, score, rationale, evidence | Milestone 3 |
| Contact | Decision maker | company, name, title, role in decision, provenance | Milestone 4 |
| OutreachDraft | Email version | prospect, contact, subject, body, findings cited, status | Milestone 4 |

```mermaid
erDiagram
  COMPANY ||--o| PROSPECT : "tracked as"
  COMPANY ||--o{ FINANCIAL_PERIOD : reports
  COMPANY ||--o{ SIGNAL : has
  COMPANY ||--o{ CONTACT : employs
  COMPANY ||--o{ RESEARCH_RUN : "researched by"
  RESEARCH_RUN ||--o{ FINDING : produces
  FINDING }o--|{ EVIDENCE : cites
  PROSPECT ||--o{ QUALIFICATION : "scored by"
  PROSPECT ||--o{ OUTREACH_DRAFT : receives
  CONTACT ||--o{ OUTREACH_DRAFT : "addressed to"
```

Rules:

- Money is stored in whole US dollars and formatted only for display.
- Ratios are calculated from `FinancialPeriod`, never stored or written by AI.
- Every researched fact carries provenance. The UI labels estimates as estimates.

## 4. How the research engine will connect

1. The user starts research. The frontend sends `POST /companies/{id}/research-runs`.
2. The backend stores a queued `ResearchRun` and returns its id straight away.
3. A worker runs the engine: **plan → collect → extract → verify → summarise**.
4. Collectors share one interface (`collect(company) -> list[Evidence]`), one per
   source type. Adding a source means adding a collector.
5. The AI layer receives evidence and returns findings against a fixed schema. A
   finding that cites no evidence is rejected.
6. The backend saves progress and findings, and streams them on
   `GET /research-runs/{id}/events` using server-sent events.
7. The Live Research view shows steps and findings as they arrive. Because progress
   is persisted, a page refresh resumes instead of restarting.

**The frontend swap.** Pages import `dataSource` from `src/lib/data`. Today that is
`mockDataSource`. An `apiDataSource` with the same `DataSource` interface will call the
backend, and the change is one line in `src/lib/data/index.ts`. Adding caching with
`use cache` or Suspense for live data happens at that point.

Collectors must respect robots.txt and each site's terms, rate-limit per host, and
treat page content as untrusted data, never as instructions to the AI layer.

## 5. Decisions made

| Decision | Choice | Why |
|---|---|---|
| Repository | One repo, separate top-level folders | API contract and UI change together |
| API style | REST, with SSE for progress | Progress is one-way, so WebSockets add nothing |
| Backend framework | FastAPI | Typed models give an OpenAPI schema for generating frontend types |
| Workspace sections | Nested routes | Deep links, independent loading, good on a phone |
| Charts | Small in-house components | Current charts are simple bars; revisit at Peer Analysis |
| Theme | Light only | One polished theme first; colours are tokens, so dark can follow |

## 6. Open decisions

| Decision | Recommendation | Needed by |
|---|---|---|
| Company data sources | Start with public filings, company sites and news; price a licensed provider for private-company financials | Milestone 2 |
| Job queue | PostgreSQL-backed queue, to avoid running Redis at first | Milestone 2 |
| AI provider | Choose one behind the `ai/` interface, and compare on a fixed evaluation set | Milestone 2 |
| Fit score | Weighted rules your team can inspect, with AI explaining but not setting the score | Milestone 3 |
| Users and tenancy | Decide single team or multi-organisation before the first migration | Before the database |
| Authentication | Managed provider with SSO | Before any real data |
| Contact data | Agree permitted sources, retention and opt-out handling with compliance | Milestone 4 |
| Sending email | Draft and copy only at first; sending needs compliance review | Milestone 4 |
| Hosting | Choose once data residency requirements are known | Before first deployment |

## 7. Milestones

1. **Foundation (current):** app shell, design system, Dashboard, Prospects, Company Card, Company Metrics.
2. **Live Research:** Research page and workspace section with a simulated run, then the backend and engine.
3. **Peer Analysis and Qualification.**
4. **Key Contacts and Outreach Email.**
5. **Real services:** database, authentication, live collectors and AI.
