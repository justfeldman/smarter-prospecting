# Architecture

Status: milestones 1 and 2 are built. Items under [Open decisions](#open-decisions) are not settled.

## 1. System overview

```mermaid
flowchart LR
  UI["frontend/<br/>Next.js"] -->|"REST + SSE"| API["backend/<br/>FastAPI"]
  API --> DB[("database/<br/>PostgreSQL")]
  API -->|"enqueue run"| ENG["research/<br/>engine + scrapers"]
  API -->|"stored evidence"| AI["ai/<br/>analyzers"]
  ENG -->|"evidence, progress"| API
  AI -->|"structured findings"| API
```

| Part | Owns | Must not |
|---|---|---|
| `frontend/` | Presentation, navigation, display formatting | Hold secrets, call AI providers, scrape, or query PostgreSQL |
| `backend/` | HTTP API, auth, validation, persistence, starting research runs | Contain scraping logic or prompts |
| `research/` | Collecting public sources, normalising them into evidence, reporting progress | Write to PostgreSQL or know about HTTP routes |
| `ai/` | The analyzer interface, analysis, findings schema | Fetch web pages or write to PostgreSQL |
| `database/` | Schema and migrations | Contain business rules |

Only the backend crosses these boundaries. `research/` and `ai/` are Python packages
with typed inputs and outputs. `research/` depends on nothing else here; `ai/` uses only its
evidence schema.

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
│       │   ├── research/
│       │   └── workspace/
│       ├── lib/
│       │   ├── data/       Data-source interface: samples plus the backend
│       │   ├── metrics.ts  Ratio calculations (pure, tested)
│       │   └── format.ts   Money, percent and date display
│       └── types/          Domain model = the future API contract
├── backend/                API, worker, and all SQL (`repository.py`)
├── research/               Engine, collectors and the safe web fetcher
├── ai/                     Findings schema and the rule-based analyzer
└── database/migrations/    SQL files, applied in order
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
| ResearchRun | One execution, and its place in the queue | company, status, status of each source, attempt, error | Built |
| Finding | One claim from a run | category, statement, publication date, confidence and its reason, evidence | Built |
| Evidence | Captured source material | URL, title, publisher, publication and retrieval dates, excerpt | Built |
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
- A missing publication date is stored as missing. It is never estimated.
- Every researched fact carries provenance. The UI labels estimates as estimates.

## 4. How research works

1. **Research Company** sends `POST /companies/{slug}/research-runs`. The backend stores a queued
   run and returns it. If a run is already active, that one is returned.
2. The **worker**, a separate process, claims the run from PostgreSQL (`FOR UPDATE SKIP LOCKED`).
   It sends a heartbeat; a run whose worker dies is picked up again after a minute, three times at
   most. A worker that has lost its run can no longer write to it.
3. **Collect** (`research/`). Each collector returns raw evidence, which is stored at once.
   A failing source never stops the others.
4. **Analyze** (`ai/`). An analyzer receives only the stored evidence and returns findings. Any
   finding citing a URL that was not collected is dropped, whichever analyzer produced it.
5. The page follows `GET /research-runs/{id}/events` (server-sent events). Each event is the whole
   run read from the database, so a refresh or reconnect simply continues.

| Source | Credentials | Provides |
|---|---|---|
| Company website | None | Home, about and news pages, plus up to six linked articles |
| News and web search | `BRAVE_SEARCH_API_KEY` | News, acquisitions, expansion, financing, appointments |
| SEC EDGAR | None (contact address requested) | Form 8-K reports from the past two years |
| Sample sources | None | Bundled fictional evidence, for the fictional companies only |

### Nothing found is not the same as could not look

| Source status | Meaning |
|---|---|
| `collected`, `empty` | The source was read. `empty` means it had nothing |
| `unavailable`, `not_configured` | The source was not read, so nothing is known |
| `skipped` | Does not apply, such as SEC filings for an unlisted company |

A run fails if no source could be read. If only some could, the page says the results are
incomplete and names what is missing.

### Matching the right company

Search results must contain the company's full name. SEC filers are matched by ticker or exact name
only. A company sharing its name with another can still attract the wrong news, so check the cited
sources. Fictional companies never reach the web.

### Confidence

High: an official filing, an announcement on the company's own site, or two separate publishers.
Medium: one publisher, or the company's description of itself. Low: the source states no date.

### Safety

Website addresses come from users, so `research/src/smarter_research/http.py` refuses private
addresses and unusual ports, on every redirect too, and connects to the address it checked. It
respects robots.txt, spaces out requests and caps response size. When outbound traffic goes through
a proxy, name resolution is the proxy's, so the proxy must enforce its own rules.

### Extending

- **A source:** implement `Collector` and add it to `live_collectors()`.
- **A search provider:** implement `SearchProvider`.
- **An AI model:** implement `Analyzer`. Treat evidence text as untrusted data, never as
  instructions.

## 5. Decisions made

| Decision | Choice | Why |
|---|---|---|
| Repository | One repo, separate top-level folders | API contract and UI change together |
| API style | REST, with SSE for progress | Progress is one-way, so WebSockets add nothing |
| Backend framework | FastAPI | Typed models give an OpenAPI schema for generating frontend types |
| Workspace sections | Nested routes | Deep links, independent loading, good on a phone |
| Charts | Small in-house components | Current charts are simple bars; revisit at Peer Analysis |
| Job queue | PostgreSQL | No second service to run |
| Search provider | Brave Search, behind an interface | Covers web and news with page dates |
| Analysis | Fixed rules that quote sources | Works without an AI provider and cannot invent text |
| Theme | Light only | One polished theme first; colours are tokens, so dark can follow |

## 6. Open decisions

| Decision | Recommendation | Needed by |
|---|---|---|
| Search plan | Confirm the chosen Brave plan permits storing results | Before regular use |
| Private-company financials | Price a licensed provider | Milestone 3 |
| AI provider | Choose one behind `Analyzer`, and compare it with the rules on a fixed set | When AI summaries are wanted |
| Fit score | Weighted rules your team can inspect, with AI explaining but not setting the score | Milestone 3 |
| Users and tenancy | The schema assumes one team. Separate organisations would need a column on `companies` | Before real users |
| Authentication | Managed provider with SSO | Before the backend is reachable from other machines |
| Contact data | Agree permitted sources, retention and opt-out handling with compliance | Milestone 4 |
| Sending email | Draft and copy only at first; sending needs compliance review | Milestone 4 |
| Hosting | Choose once data residency requirements are known | Before first deployment |

## 7. Milestones

1. **Foundation (done):** app shell, design system, Dashboard, Prospects, Company Card, Company Metrics.
2. **Live Research (done):** research engine, job queue, database, API and the Live Research section.
3. **Peer Analysis and Qualification.**
4. **Key Contacts and Outreach Email.**
5. **Production:** authentication, AI analysis, hosting, and pipeline state in the database.
