# Platform backend foundation: build brief for Grok in Cursor

> **Replaced on 2026-12-28.** Milestone 1 is built in `bd/platform/`, with small differences. Do not
> build from this. Read `BACKEND_ARCHITECTURE.md` and `HANDOFF.md`. Section 6 is still the plan for
> later modules.

Build one central business database on my website. Prospecting is its first application. Consulting,
project delivery, automations and marketing come later and must fit without redesigning it.

## How to use this (for the owner)

1. Open your **website's** repository in Cursor. Work on a new branch, not the live site.
2. Add this file to it as `docs/PLATFORM-BRIEF.md`.
3. Paste **Prompt 1**. Read the answer. It should change nothing.
4. If it looks right, paste **Prompt 2**.
5. Paste **Prompt 3** in a new chat, so the work is checked with fresh eyes.

**Prompt 1: look, do not touch**

> Read docs/PLATFORM-BRIEF.md in full. Then inspect this repository and answer section 2 of the
> brief. Do not change, create or install anything. Finish with your plan for Milestone 1 and any
> question you cannot answer from the code. Then stop.

**Prompt 2: build**

> Build Milestone 1 from docs/PLATFORM-BRIEF.md, following your plan and my answers. Do only what is
> in Milestone 1. Do not change existing pages. Run every check in section 8 and show me the real
> output. If a check fails, say so. Finish by writing docs/HANDOFF.md.

**Prompt 3: check**

> You did not write this code. Compare this branch with docs/PLATFORM-BRIEF.md, section by section.
> List anything missing, wrong or beyond Milestone 1, with file and line. Try to read company data
> without signing in, and report what happened. Do not fix anything yet.

---

## 1. Rules

These win over convenience. If one gets in the way, stop and ask.

1. **One company, one permanent record.** Everything points at `companies.id`. It never changes.
2. **A company is not a client.** Prospect, client and partner are *relationships* a company has,
   with dates. There is no `clients` table and no `is_client` column. One company can be a past
   client and a current prospect at once.
3. **Every fact has an origin.** It came from a source with an address, from a person, or it is our
   inference. The three are never mixed. Unknown stays null. Never fill gaps with plausible data.
4. **"Could not read" is not "nothing found".** Store failed research as failed, with the reason.
5. **People win over machines.** Research never overwrites or restores what a user changed or removed.
6. **Change the schema only with new migrations.** Never edit one that has been applied.
7. **Private by default.** This lives on a public website. Every platform route needs a signed-in,
   allowed user, checked on the server. The browser never talks to the database directly.
8. **No secrets in code**, in the browser, in logs or in this database. That includes client
   passwords and API keys: later modules store only the name of a secret kept in a secret manager.
9. **No real companies or people in the repository.** Tests and samples use made-up names,
   `.example` domains and 555-01xx phone numbers.
10. **Nothing is sent to anyone** in Milestone 1: no emails, no messages, no calls.
11. **Do not build ahead.** Section 6 shows that later modules fit. It is not a request to build them.

## 2. Inspect first

Answer from the code, with file names:

- Framework, language and hosting. Can it run server code? A site builder (Wix, Squarespace,
  Webflow) or static export cannot. If so, stop: the platform should be a separate app at a
  subdomain such as `app.<domain>`, leaving the website alone.
- Existing database, sign-in, API routes, forms, analytics and environment variables (names only,
  never values).
- What must keep working, and how it is tested and deployed.

Choose in this order: what the site already uses, then **PostgreSQL** with plain SQL migrations.
Do not add a second database or a second sign-in system. If the site has neither, recommend one
hosted option with its current price and wait for approval before creating an account.

## 3. Structure

```
CENTRAL BUSINESS DATABASE
  companies ─┬─ company_identifiers     where each record came from, prevents duplicates
             ├─ company_relationships   prospect, client, partner, with dates
             ├─ contacts                people
             ├─ research_runs ── facts  what was read, and what it said
             ├─ list_companies ── lists Today's 100 and other lists
             ├─ activities              one timeline: notes, calls, emails, meetings, changes
             └─ (later) opportunities, engagements, projects, automations, campaigns

APPLICATIONS
  Prospecting · CRM · AI Consulting · Project Delivery · Marketing
```

Folders, adapted to the site's own layout:

```
platform/
  db/migrations/     plain SQL, numbered
  db/                the only code that contains SQL
  domain/            types, validation and rules; no database or web code
  api/               thin routes: check the user, validate, call db, answer
  import/            the import from Prospect Map
docs/PLATFORM-BRIEF.md
docs/HANDOFF.md
```

An application may read and write only through `platform/`. It never adds its own copy of a company.

## 4. Schema for Milestone 1

This runs on PostgreSQL 15 or newer. Use it as written unless inspection gives a reason not to, and
then say why. If the site's sign-in already has a users table, reference that in place of
`platform_users`.

```sql
CREATE TABLE platform_users (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    -- The id the sign-in provider gives. Nobody gets in without a row here.
    auth_id     text NOT NULL UNIQUE,
    name        text NOT NULL,
    role        text NOT NULL CHECK (role IN ('owner', 'member')),
    created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE companies (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name         text NOT NULL CHECK (btrim(name) <> ''),
    website      text,
    phone        text,
    email        text,
    address      text,
    city         text,
    province     text,
    area         text,
    -- Our own grouping, such as store, medspa, agency or fitness.
    segment      text,
    locations    integer CHECK (locations > 0),
    latitude     double precision CHECK (latitude BETWEEN -90 AND 90),
    longitude    double precision CHECK (longitude BETWEEN -180 AND 180),
    naics_code   integer,
    activity     text,
    staff_range  text,
    created_at   timestamptz NOT NULL DEFAULT now(),
    updated_at   timestamptz NOT NULL DEFAULT now(),
    -- Hidden, not deleted: history still points here.
    archived_at  timestamptz,
    -- Set when this turned out to be a duplicate.
    merged_into  uuid REFERENCES companies CHECK (merged_into <> id)
);
CREATE INDEX companies_by_name ON companies (lower(name));

-- The same business has an id in every source. This is what stops an import making duplicates.
CREATE TABLE company_identifiers (
    source       text NOT NULL,
    external_id  text NOT NULL,
    company_id   uuid NOT NULL REFERENCES companies,
    PRIMARY KEY (source, external_id)
);
CREATE INDEX company_identifiers_by_company ON company_identifiers (company_id);

-- What a company is to us, over time.
CREATE TABLE company_relationships (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id   uuid NOT NULL REFERENCES companies,
    kind         text NOT NULL CHECK (kind IN ('prospect', 'client', 'partner', 'supplier')),
    status       text NOT NULL,
    owner_id     uuid REFERENCES platform_users,
    next_step    text,
    next_step_on date,
    started_on   date NOT NULL DEFAULT current_date,
    ended_on     date CHECK (ended_on >= started_on),
    created_at   timestamptz NOT NULL DEFAULT now(),
    updated_at   timestamptz NOT NULL DEFAULT now(),
    CHECK (CASE kind
        WHEN 'prospect' THEN status IN
            ('new', 'researched', 'contacted', 'replied', 'meeting', 'won', 'not_now', 'not_a_fit')
        WHEN 'client' THEN status IN ('onboarding', 'active', 'paused', 'ended')
        ELSE status IN ('active', 'ended') END)
);
-- One open relationship of each kind at a time. Ended ones stay as history.
CREATE UNIQUE INDEX one_open_relationship ON company_relationships (company_id, kind)
    WHERE ended_on IS NULL;

CREATE TABLE contacts (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id   uuid NOT NULL REFERENCES companies,
    name         text NOT NULL CHECK (btrim(name) <> ''),
    title        text,
    email        text,
    phone        text,
    -- The page that names them. Null when a user added them.
    source_url   text,
    -- Added or changed by a user, so research leaves it alone.
    is_edited    boolean NOT NULL DEFAULT false,
    created_at   timestamptz NOT NULL DEFAULT now(),
    updated_at   timestamptz NOT NULL DEFAULT now(),
    -- Removed by a user. Kept so that research does not bring the person back.
    removed_at   timestamptz
);
CREATE UNIQUE INDEX one_contact_per_name ON contacts (company_id, lower(name));
CREATE INDEX contacts_by_email ON contacts (lower(email));

-- Canada's anti-spam law: why we may write to an address, and who must never get email.
CREATE TABLE email_permissions (
    email        text PRIMARY KEY CHECK (email = lower(email)),
    status       text NOT NULL CHECK (status IN
        ('express', 'existing_business', 'published', 'unsubscribed', 'refused')),
    -- What proves it: a page, a form, a message, a contract.
    evidence     text NOT NULL,
    recorded_at  timestamptz NOT NULL DEFAULT now(),
    expires_on   date
);

CREATE TABLE research_runs (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id   uuid NOT NULL REFERENCES companies,
    -- Which researcher did it: website rules today, an AI later.
    method       text NOT NULL,
    status       text NOT NULL CHECK (status IN ('queued', 'done', 'unavailable')),
    reason       text,
    requested_at timestamptz NOT NULL DEFAULT now(),
    finished_at  timestamptz,
    CHECK (status <> 'unavailable' OR reason IS NOT NULL),
    CHECK ((status = 'queued') = (finished_at IS NULL)),
    -- Lets a fact prove that it belongs to the same company as its run.
    UNIQUE (id, company_id)
);
CREATE INDEX research_runs_by_company ON research_runs (company_id, requested_at DESC);

CREATE TABLE facts (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id   uuid NOT NULL REFERENCES companies,
    run_id       uuid,
    -- Such as about, email, news, opening, warning. New kinds need no migration.
    kind         text NOT NULL,
    origin       text NOT NULL CHECK (origin IN ('source', 'user', 'inference')),
    content      text NOT NULL,
    -- The source's own words.
    quote        text,
    source_url   text,
    -- The date the source states. Null when it states none.
    stated_on    date,
    recorded_at  timestamptz NOT NULL DEFAULT now(),
    CHECK (origin <> 'source' OR source_url IS NOT NULL),
    FOREIGN KEY (run_id, company_id) REFERENCES research_runs (id, company_id)
);
CREATE INDEX facts_by_company ON facts (company_id, kind);

CREATE TABLE lists (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name         text NOT NULL,
    -- Set for a daily outbound list. The daily limit is a rule in domain/, now 100.
    list_date    date UNIQUE,
    created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX lists_by_name ON lists (lower(name));

CREATE TABLE list_companies (
    list_id      uuid NOT NULL REFERENCES lists ON DELETE CASCADE,
    company_id   uuid NOT NULL REFERENCES companies,
    added_at     timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (list_id, company_id)
);
CREATE INDEX list_companies_by_company ON list_companies (company_id);

-- One timeline for every application.
CREATE TABLE activities (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id   uuid NOT NULL REFERENCES companies,
    contact_id   uuid REFERENCES contacts,
    kind         text NOT NULL CHECK (kind IN ('note', 'call', 'email', 'meeting', 'change')),
    direction    text CHECK (direction IN ('in', 'out')),
    summary      text NOT NULL,
    body         text,
    -- Details that only one application needs. Anything searched or counted gets a column.
    details      jsonb NOT NULL DEFAULT '{}',
    user_id      uuid REFERENCES platform_users,
    occurred_at  timestamptz NOT NULL DEFAULT now(),
    created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX activities_by_company ON activities (company_id, occurred_at DESC);
```

On a service that exposes tables to the browser automatically, such as Supabase, also enable row
level security on **every** table with no public policies, so only the server can read them.

## 5. API for Milestone 1

JSON. Every route checks the user first, validates its input, and answers 401, 403, 404, 409 or 422
with `{ "error": { "code", "message" } }`. Lists are paged, 50 by default and 200 at most.

| Route | Does |
|---|---|
| `GET /companies` | Search by name; filter by relationship, status, area, industry, list |
| `POST /companies` | Create. 409 with the existing record if the identifier or website is known |
| `GET /companies/:id` | **The full record:** facts, contacts, relationships, latest research, lists, recent activity |
| `PATCH /companies/:id` | Change fields, archive or restore |
| `POST /companies/:id/relationships` | Start one, such as client, and write a `change` activity |
| `PATCH /relationships/:id` | Status, next step or end date, with a `change` activity |
| `POST /companies/:id/contacts`, `PATCH`, `DELETE /contacts/:id` | People. Delete sets `removed_at` |
| `GET`, `POST /companies/:id/activities` | The timeline |
| `GET`, `POST /lists`, `PUT`, `DELETE /lists/:id/companies/:companyId` | Lists. A daily one stops at 100 |

Winning a prospect is one transaction: end the prospect relationship as `won`, start the client
relationship, write one activity. The company, contacts and history do not move.

## 6. Later modules, to show they fit

Do not create these. Each arrives with the milestone that uses it.

| Milestone | Tables | Hangs off |
|---|---|---|
| 2. CRM and opportunities | `opportunities`, `proposals` | company, contact |
| 3. Outbound | `templates`, `email_drafts`, `email_messages` | company, contact, list, `email_permissions` |
| 4. Consulting | `engagements`, `audits`, `audit_findings` | company, won opportunity |
| 5. Delivery | `projects`, `tasks`, `deliverables` | engagement |
| 6. Automations | `automations`, `automation_runs`, `integrations` | project, company |
| 7. Marketing | `campaigns`, `assets` | company, or our own business |
| 8. Billing | keep in accounting software; store only its ids | engagement |

Each may add a nullable link to `activities`, such as `project_id`, so the timeline stays single.
Each needs its own agreement on who may see client data before real client data goes in.

## 7. Import from Prospect Map

Prospect Map is my working prospecting app. It keeps its data in one SQLite file, `prospects.db`,
and its README and HANDOFF describe it. Write an import that can run twice without making duplicates.

| Prospect Map | Platform |
|---|---|
| `companies.id` | `company_identifiers`, source `prospect-map` |
| `companies` | `companies`. `lng` and `lat` are longitude and latitude |
| `pipeline` | an open `prospect` relationship. `qualified`, `research` and `contact` become `researched`, `ready` too, `contacted` stays, `notFit` is `not_a_fit`. `follow_up` is `next_step_on` |
| `checks` | `research_runs`, method `home-page-check`, and one `source` fact for each entry of `evidence` |
| `answers` | facts with origin `user` |
| in any list, without a `pipeline` row | an open `prospect` relationship with status `new` |
| `lists`, `list_companies` | `lists`, `list_companies`. `is_daily = 1` means the name is the `list_date` |
| `contacts` | `contacts`. `is_removed = 1` becomes `removed_at` |
| `research` | `research_runs`, method `website-rules`, and `facts` from its `findings` JSON |
| `notes` | one `note` activity |

In `findings`: `about`, `emails`, `news` and `refusesEmail` are facts with origin `source`. The fit
score is calculated, so do not import it: bring the rules in `src/features/fit/score.ts`. A company
with `refusesEmail` must never be emailed: add its addresses to `email_permissions` as `refused`.

Import only companies that are in a list or have a status, answers, research, contacts or notes, not
all 50,000.
Test with a small made-up file. Never commit `prospects.db`.

## 8. Milestone 1 is done when

Show the real output of each:

- [ ] Migrations run on an empty database, and running them again changes nothing.
- [ ] Without signing in, every platform route answers 401. A signed-in stranger gets 403.
- [ ] A test takes one company from prospect to client to two later relationships. Its id, contacts
      and history are unchanged.
- [ ] Creating the same company twice gives one record. Importing the same file twice adds nothing.
- [ ] A contact removed by a user stays removed after the next import.
- [ ] A fact with origin `source` and no address is refused.
- [ ] The 101st company in a daily list is refused.
- [ ] Data is still there after a restart, and a backup was restored once to prove it works.
- [ ] The existing website builds, its tests pass and its pages are unchanged.
- [ ] No secret and no real company or person is in the repository, history included.
- [ ] `docs/HANDOFF.md` is written, with the headings below.

```
# Handoff
## What works
## Not built yet
## Data model            version, tables, and what changed
## Rules and limits
## How to run and check
## Known problems
## Next session          one goal, and how we will know it is done
```

After that, the first Milestone 2 session is a single company page that shows the full record.
