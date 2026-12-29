# Backend architecture

The platform is one PostgreSQL database for every business we know. Prospecting is its first
application. The database code lives in `platform/`. There are two ways in:

- **The app's own pages** use `src/data/app-store.ts` on the server. Its methods speak in the map's
  words, such as a stage or the id of a pin, and check the same session as the API.
- **Everything else** uses `/api/platform`.

## Where the database runs

`platform/db.ts` opens one of two, and the rest of the code cannot tell which:

- **Inside the app**, the default: PGlite, which is PostgreSQL built to run inside another program,
  with its files in `data/platform`. One program at a time can have it open.
- **On a server**, when `PLATFORM_DATABASE_URL` is set. PostgreSQL 16 or newer.

`platform/setup.ts` gets either ready at the first request: it applies missing migrations, makes the
organization "My business" for the local user, and brings over an earlier `data/prospects.db` once.
The table `imports` remembers that, so an old file never comes back over newer work.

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
               ├─ research_queue                        websites waiting to be read
               ├─ email_suppressions                    addresses that said no
               ├─ sender_profiles                       who our emails come from
               └─ campaigns                             ours, or made for a client company
directory_listings                                      every business on the map, ours or not
```

A pin on the map is a `directory_listings` row: public reference data that belongs to nobody. It
becomes a company of an organization when somebody checks its website, picks it or changes it.
`company_identifiers` with source `prospect-map` joins the two. A new reading of the directory
updates a company too, except where somebody changed it.

| Table | State |
|---|---|
| `organizations`, `users`, `organization_members` | Live |
| `companies`, `company_identifiers`, `company_relationships` | Live |
| `contacts`, `email_suppressions` | Live |
| `prospect_lists`, `prospect_list_entries` | Live |
| `activities` | Live: every change writes one, and so does every email, call, reply and meeting |
| `sender_profiles` | Live: one for each organization |
| `growth_settings`, `growth_rounds` | Live: the engine's pace, and what each round decided and found |
| `directory_listings`, `research_queue`, `imports` | Live, used by the app's pages |
| `research_runs`, `facts` | Live. Each reading of a website is a run, and the latest one counts. Answers are facts with origin `user`. No API yet. They replace the planned `research_notes`, which could not hold a source, a quote or a failed reading |
| `opportunities`, `engagements`, `projects`, `automation_systems`, `campaigns` | Tables only |

## Rules the database itself enforces

- **One organization.** Every table but `organizations`, `users` and
  `directory_listings` has `organization_id`. Links
  between tables include it, so a list cannot hold another organization's company. Every query
  filters on it as well.
- **A company is not a client.** There is no client table or column. `company_relationships` has one
  open row of each kind, and closed ones stay as history.
- **No duplicates.** A website belongs to one company in each country. A company is in a list once.
- **Limits.** A trigger counts a list's companies (100 a day) and top picks (10) while the list is
  locked, so two people adding at once cannot pass them.
- **Permission needs proof.** A CASL basis that claims permission is refused without a note or an
  address. `published_address_unverified` is what a found address gets: it is not permission.
- **Facts need sources.** A fact with origin `source` is refused without an address.

## Who may be emailed

The API returns the evidence and never a verdict. There is no `canEmail`. `suppressed` is true when
the contact, or anybody else in the organization with the same address, said no. Nothing in the API
takes an address off that list. The company card says "Do not send marketing email" for these, and
nothing for the others, because silence is not permission. An address changed by hand loses the proof
that belonged to the old one. A person decides, one
email at a time, and has to name the reason. It is stored with the activity.

## Sign-in

There is none yet. `platform/session.ts` answers only requests made on the same computer, as the
one user of the database inside the app, or as `PLATFORM_LOCAL_USER` on a server. **Do not host the app before that is replaced.** On a service that
shows tables to browsers, such as Supabase, also turn on row level security for every table.

## Code

```
platform/migrations/    plain SQL, up and down
platform/db.ts          the two databases: embedded.ts with pglite.ts, and server.ts
platform/setup.ts       the first request: tables, user, old data
platform/directory.ts   listings, and how one becomes a company
platform/research.ts    saves readings of websites
platform/schemas.ts     every request and answer; types come from here, and pages may import it
platform/companies.ts, contacts.ts, prospect-lists.ts   the SQL and rules of the three live parts
platform/session.ts, http.ts, errors.ts                 who is asking, checks, refusals
platform/seed.ts        made-up sample organization
platform/import.ts      brings over an earlier Prospect Map; prospect-map-file.ts reads its file
platform/cli.ts         the commands
platform/growth.ts      counts for each organization
src/data/app-store.ts   everything the pages read and write
src/app/api/platform/   thin routes
```
