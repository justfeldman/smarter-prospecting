# Backend architecture

The platform is one PostgreSQL database for every business we know. Prospecting is its first
application. It lives in `platform/`, and the only way in is `/api/platform`.

Prospect Map's own pages still read their local file, `data/prospects.db`. Milestone 2 connects them.

## Tables

```
organizations ─┬─ organization_members ── users
               ├─ companies ─┬─ company_identifiers     website and source ids: one business, one record
               │             ├─ company_relationships   prospect, client, partner, with dates
               │             ├─ contacts                people, their source and CASL evidence
               │             ├─ activities              one timeline, only added to
               │             ├─ research_runs ── facts  what was read, and what it said
               │             ├─ opportunities           sales
               │             └─ engagements ── projects ── automation_systems
               ├─ prospect_lists ── prospect_list_entries ── companies
               ├─ email_suppressions                    addresses that said no
               └─ campaigns                             ours, or made for a client company
```

| Table | State |
|---|---|
| `organizations`, `users`, `organization_members` | Live, filled by the seed and the import |
| `companies`, `company_identifiers`, `company_relationships` | Live |
| `contacts`, `email_suppressions` | Live |
| `prospect_lists`, `prospect_list_entries` | Live |
| `activities` | Live: every change writes one |
| `research_runs`, `facts` | Filled by the import. No API yet. They replace the planned `research_notes`, which could not hold a source, a quote or a failed reading |
| `opportunities`, `engagements`, `projects`, `automation_systems`, `campaigns` | Tables only |

## Rules the database itself enforces

- **One organization.** Every table but `organizations` and `users` has `organization_id`. Links
  between tables include it, so a list cannot hold another organization's company. Every query
  filters on it as well.
- **A company is not a client.** There is no client table or column. `company_relationships` has one
  open row of each kind, and closed ones stay as history.
- **No duplicates.** A website belongs to one company. A company is in a list once.
- **Limits.** A trigger counts a list's companies (100 a day) and top picks (10) while the list is
  locked, so two people adding at once cannot pass them.
- **Permission needs proof.** A CASL basis that claims permission is refused without a note or an
  address. `published_address_unverified` is what a found address gets: it is not permission.
- **Facts need sources.** A fact with origin `source` is refused without an address.

## Who may be emailed

The API returns the evidence and never a verdict. There is no `canEmail`. `suppressed` is true when
the contact, or anybody else in the organization with the same address, said no. Nothing in the API
takes an address off that list. The sending milestone decides from the evidence, with a person.

## Sign-in

There is none yet. `platform/session.ts` answers only requests made on the same computer, as the
user in `PLATFORM_LOCAL_USER`. **Do not host the app before that is replaced.** On a service that
shows tables to browsers, such as Supabase, also turn on row level security for every table.

## Code

```
platform/migrations/    plain SQL, up and down
platform/schemas.ts     every request and answer; types come from here, and pages may import it
platform/companies.ts, contacts.ts, prospect-lists.ts   the SQL and rules of the three live parts
platform/session.ts, http.ts, errors.ts                 who is asking, checks, refusals
platform/seed.ts        made-up sample organization
platform/import-prospect-map.ts   real businesses from Prospect Map's file
platform/growth.ts      counts for each organization
src/app/api/platform/   thin routes
```
