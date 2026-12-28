# Architecture

Status: milestones 1 to 5 are built. Items under [Open decisions](#open-decisions) are not settled.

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
| `bd/` | Prospect Map, a separate product: map-first BD for video ad creative, with its own database file | Read or feed Smarter Prospecting data |
| `ios/` | NextCall, a separate product: a calling app. Its list and history stay on the iPhone | Depend on the backend, or send a prospect anywhere |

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
│       │   ├── verticals/  Feature components, one folder per area
│       │   ├── leads/
│       │   ├── prospects/
│       │   ├── research/
│       │   └── workspace/
│       ├── lib/
│       │   ├── data/       Data-source interface: samples plus the backend
│       │   ├── metrics.ts  Ratio calculations (pure, tested)
│       │   └── format.ts   Money, percent and date display
│       └── types/          Domain model = the future API contract
├── backend/                API, worker, and all SQL (`repository.py`)
├── research/               Engine, collectors, business directories, safe web fetcher
├── ai/                     Findings schema and the rule-based analyzer
├── database/migrations/    SQL files, applied in order
└── ios/
    ├── CallQueueCore/      Import, voice phrases, calling loop. Tested, no iPhone needed
    ├── NextCall/           Screens, speech, dialling, contacts, Siri
    └── NextCallUITests/    Runs the loop with practice companies
```

## 3. Data models

Three things stay separate: a **Vertical** is an assigned territory, a **Lead** is a business found
in a public directory that matches it, and a **Prospect** is a company someone chose to pursue.
Adding a vertical is one row in `verticals` with its industry (NAICS) codes; no company data changes.

The central split: a **Company** is a set of researched facts, a **Prospect** is our
relationship with it. Re-running research can replace company facts and can never
overwrite pipeline stage, owner or next step.

| Model | Purpose | Key fields | Status |
|---|---|---|---|
| Vertical | Assigned territory | name, territory, goal, NAICS codes, ideal prospect (size range and name terms) | Built |
| Business | Directory entry; a lead where its code matches a vertical | name, size, address, first and last seen | Built |
| LeadDecision | Why a lead is not being pursued | being worked already, not a fit | Built |
| LeadClassification | A person overruling the rules | target, large, non-target, needs review | Built |
| OwnershipCheck / OwnershipEvidence | Who owns a company, from one look at the sources | independent, part of a group or unknown; parent, confidence, quotes, URLs, retrieval dates, status of each source | Built |
| OwnershipCorrection | A person overruling the checks | ownership, parent, note, date. Only ever added to | Built |
| NewsArticle / NewsFinding | An article that names a company, and what it reports | headline, link, publication or first-seen date, excerpt; category, confidence | Built |
| NewsSource | How far a news source has been read | from, until, last error | Built |
| Company | Researched profile | name, industry, headquarters, ownership, website, primary bank | Built |
| FinancialPeriod | One fiscal year | revenue, EBITDA, debt, cash, interest expense, employees | Built |
| Prospect | Pipeline state | company, vertical, stage and every stage reached. Fit score, owner and next step for samples only | Built |
| Signal | Dated event worth acting on | company, type, headline, date, provenance | Built |
| Provenance | Where a fact came from | source, retrieved date, confidence, estimated or reported | Built |
| ResearchRun | One execution, and its place in the queue | company, status, status of each source, attempt, error | Built |
| Finding | One claim from a run | category, statement, publication date, confidence and its reason, evidence | Built |
| Evidence | Captured source material | URL, title, publisher, publication and retrieval dates, excerpt | Built |
| PeerSet / PeerMetric | Comparable companies | company, peers, metric, median, percentile | Milestone 6 |
| Qualification | Explains the fit score | criterion, weight, score, rationale, evidence | Milestone 6 |
| Contact | Decision maker | company, name, title, role in decision, provenance | Milestone 7 |
| OutreachDraft | Email version | prospect, contact, subject, body, findings cited, status | Milestone 7 |

```mermaid
erDiagram
  VERTICAL }o--o{ BUSINESS : "matches by code"
  VERTICAL ||--o{ PROSPECT : "worked in"
  BUSINESS ||--o| PROSPECT : "pursued as"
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
| News feeds and GDELT | None | Articles the worker already read in bulk and found to name the company |
| News and web search | `BRAVE_SEARCH_API_KEY` | News, acquisitions, expansion, financing, appointments |
| SEC EDGAR | None (contact address requested) | Form 8-K reports from the past two years |
| Sample sources | None | Bundled fictional evidence, for the fictional companies only |

### Finding leads

The worker loads the City of Mississauga Business Directory when it starts and weekly after that.
Several listings of one business become one lead. "New this week" means first listed after the first
load. The directory is opt-in, covers Mississauga only, and comes out yearly, so its address in
`directories/mississauga.py` needs updating with each edition. Its e-mail addresses are not
collected. Its terms allow any lawful use and must be linked wherever the data is shown.

### Is it a realistic prospect?

`smarter_ai/lead_fit.py` classifies every lead when it is read, from the vertical's own definition
of an ideal prospect. Nothing is deleted, each result states its reason, and a person's
classification always wins.

| Classification | Assigned when |
|---|---|
| Non-target | The name has one of the vertical's non-target terms, shares a name with bank or insurer listings in the directory, or repeats a larger listing |
| Large / institutional | Same name as a US-listed company, an institution term, or above the ideal size |
| Needs review | Size not stated, possible Canadian arm of a larger company, or the name does not fit the vertical |
| Target | None of the above. This means not ruled out, not confirmed as independent |

No list of well-known names is kept, because real companies do not belong in the repository. Large
private or foreign groups with a small local office are therefore missed until someone reclassifies
them. A single shared word with a listed company only leads to review.

### News

News is read once and compared with every company in every vertical, pursued or not. Searching for
each company separately does not work without a key: GDELT limits its search to one request in five
seconds and asks heavier users to read its bulk files.

- `smarter_research/news/sources.py` reads trade publications and press releases through their own
  feeds, which state publication dates, and GDELT's bulk list of world news, which only states when
  an article was first seen. That date is always labelled as such.
- The worker reads new items every 15 minutes, after any research. The first start goes back
  `NEWS_HISTORY_DAYS` (30 unless set; GDELT keeps about 90), roughly seven seconds a day of news.
- `news/watchlist.py` decides which companies an article may be about. Ordinary words such as
  "Summit" need the company's own town in the text, common two-word names need the region, and an
  article about "Osprey" is not credited to "Osprey Canada". Some real news is missed as a result.
- The article is opened, where its site allows, for its date and the sentences naming the company.
- The same rules as research read the articles. A headline or sentence must name the company to
  become a finding; other articles are listed as mentions.
- Each source shows the period it was really read for and its last error. A failed read starts
  again from the same place, so nothing is skipped silently.
- Research runs and ownership checks use the stored articles too.

To add a source, add a `NewsSource` to `news_sources()`. Sites that refuse automated readers are left
alone. A company added by hand is followed from then on; earlier world news is not read again.

### Who owns it?

Ownership is a fact about the company. Whether to pursue it is a banking decision. They are stored
apart, and ownership never changes a lead's classification, hides it or removes it.

| Ownership | Requires |
|---|---|
| Independent | A statement about ownership: "family-owned", "owned by its founders", an owner on the team page, or a register entry saying people control it |
| Part of larger group | A named parent or controlling organisation |
| Unknown | Everything else, including sources that disagree |

- Finding no parent is never evidence of independence. Neither is "independent brokerage", which
  means independent of insurers, nor "Canadian-owned" or "privately held".
- `research/` collects through `ownership_collectors()`: the website's home, about, team and
  acquisition pages with their footers, the global register of legal entities (GLEIF), stored news
  and, with a key, one Brave search. To connect another source, add a `Collector` to that list.
- `smarter_ai/ownership.py` reads the text with fixed rules. Every conclusion quotes a sentence that
  is checked against the collected source before it is stored.
- Clues that do not settle it are kept under Unknown: a franchise, an unnamed parent, an announced
  but uncompleted sale, a web address that now leads elsewhere, a company of the same name in
  another city, or a website that never names the company.
- An answer belongs to the company, so every vertical and the prospect page share it. A correction
  always wins, survives re-checks and directory reloads, and is never deleted.
- If a source that supported an answer cannot be read next time, the earlier answer stays.
- Employee numbers and locations are shown beside ownership but are not used as evidence of it.

Checks run when someone asks, for one company or for every unchecked potential lead in a vertical.
The worker does them one at a time, after any research. Limits: pages drawn entirely by scripts
cannot be read, few small companies are in the register, and Ontario's own company register has no
free access. Many small companies state nothing and stay Unknown.

### Reasons to call

The view `reasons_to_call` is the only definition: a development in a category that can lead to a
banking need, reported in the past 180 days, with at least medium confidence, and not only a filing
title. Everything else is still shown, but not as a reason to call. The "possible relevance" text
comes from `smarter_ai/relevance.py`, is an inference, and is always labelled as one.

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
sources. When a name has fewer than two distinctive words and the source does not mention the
company's city, confidence is low. Fictional companies never reach the web.

### Confidence

High: an official filing, an announcement on the company's own site, or two separate publishers.
Medium: one publisher, or the company's description of itself. Low: the source states no date, or
may be about another company. GDELT gives the date it first saw an article, which is shown as that
and never as the publication date.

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
| Lead source | City of Mississauga open data | Free, licensed for this, has industry codes and size |
| News | Read in bulk and matched to every company; Brave Search optional | Free, no key, covers leads nobody has researched yet |
| Analysis | Fixed rules that quote sources | Works without an AI provider and cannot invent text |
| Ownership | Stored per company, apart from lead classification | A fact and a banking decision change for different reasons |
| Corporate records | GLEIF register | Free, official and states parents. Wikidata was rejected: its rules for robots exclude the API |
| Theme | Light only | One polished theme first; colours are tokens, so dark can follow |

## 6. Open decisions

| Decision | Recommendation | Needed by |
|---|---|---|
| Search plan | Confirm the chosen Brave plan permits storing results | Before regular use |
| Ontario corporate records | Price access if website evidence leaves too many Unknown | After real use |
| Private-company financials | Price a licensed provider | Milestone 6 |
| AI provider | Choose one behind `Analyzer`, and compare it with the rules on a fixed set | When AI summaries are wanted |
| Fit score | Weighted rules your team can inspect, with AI explaining but not setting the score | Milestone 6 |
| Greater Toronto leads | Look for similar open directories, city by city | When Mississauga is covered |
| Users and tenancy | The schema assumes one team. Separate organisations would need a column on `companies` | Before real users |
| Authentication | Managed provider with SSO | Before the backend is reachable from other machines |
| Contact data | Agree permitted sources, retention and opt-out handling with compliance | Milestone 7 |
| Sending email | Draft and copy only at first; sending needs compliance review | Milestone 7 |
| Hosting | Choose once data residency requirements are known | Before first deployment |

## 7. Milestones

1. **Foundation (done):** app shell, design system, Dashboard, Prospects, Company Card, Company Metrics.
2. **Live Research (done):** research engine, job queue, database, API and the Live Research section.
3. **Verticals, Lead Finder and news (built).**
4. **Ownership (built):** who owns each company, with evidence and corrections.
5. **Live news (built):** feeds and world news matched to every lead and prospect.
6. **Peer Analysis and Qualification.**
7. **Key Contacts and Outreach Email.**
8. **Production:** authentication, AI analysis and hosting.
