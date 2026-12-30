# Handoff

Read this first, then `README.md`. Update this file at the end of every session.

## Structure

The app is for outreach: whom to contact, why, what to say, and what happened. The user decided this on 2026-12-30. Four
sections and Settings are in the menu; everything else is a view inside them or works in the background.

| Section     | Pages                                                                                              |
| ----------- | -------------------------------------------------------------------------------------------------- |
| Find        | `/` best prospects and a request in words, `/map`, `/near`, `/companies` lists, `/contacts` people |
| Reach out   | `/go` next in line, `/check-in` feedback, `/linkedin` approve, `/instagram`                        |
| Pipeline    | `/pipeline`, one status for each prospect. The rules are in `src/features/pipeline/steps.ts`       |
| Performance | `/performance`, `/news` one-page report, `/dashboard` numbers of our list                          |
| Settings    | `/email`, `/connections`, `/team`, `/ai`, `/reader`, `/email/campaign`, `/outbound`                |

- **A request in words:** `src/features/find/ask.ts` reads it by fixed rules, not AI, and the page shows what was understood.
  Employees are not known, and it says so.
- **Events are counted apart:** a call, a visit, a conversation (`talk`) and a written reply (`reply`). Never merge them.
- **Assigned person:** `company_relationships.owner_id`. Whoever first logs something gets the prospect if nobody has it.
- **A wrong entry** can be corrected or taken back on the card. It stays in the database with `removed_at`.
- An individual prospect is the record. A campaign is a way to work on a group of them.

## What works

- **Map:** about 50,000 businesses in Canada and 43,000 in Australia, one country at a time. Filter by
  type, province or state, locations, fit, status and
  contact details. Clicking a pin opens the company card.
- **Pin colours:** not contacted, emailed, called, replied, meeting, not a fit, and a red ring when a
  follow-up is due. The legend filters. Definitions are in `features/outreach/plan.ts`.
- **Company card:** `CompanyProfile`, one page in the order of the work: next step, why, who, what to
  say, what happened. The map shows the same card.
- **Fit:** a check of the home page, up to 200 companies at a time, scored on five questions.
- **Outreach:** every email, call, reply and meeting is logged with a follow-up date. Tries count up
  until they answer, four at most.
- **Email:** four templates that fill themselves in, a test to yourself, and one email at a time to a
  company from its card. See "Sending email".
- **Campaign:** `/email/campaign` picks the first 1,000 (600 in Australia, 400 in Canada) into a normal
  list, prepares each day's emails and sends them one by one after one approval.
- **Accounts:** optional. `/team` makes them, invites people and shows progress. See "Accounts".
- **Connections:** `/connections`: Outlook with calendar and OneDrive, Gmail, Calendly, Hunter and Apollo, for each user.
- **Check in:** `/check-in`, for somebody with no time. Fixed rules in `src/features/checkin/understand.ts` turn a
  sentence into company, what happened and follow-up; the person confirms before anything is saved. Listening is the
  browser's own; the preview uses claude.ai's dictation. `themes.ts` counts what companies tell us.
- **Notification Centre:** the bell in the corner, `src/features/notices`. It is made from the outreach log and looks
  every 30 seconds; what is new is kept for each member (`organization_members.notices_seen_at`). Outlook replies
  reach it through the engine. It sends nothing outside the app.
- **Instagram messages:** under Instagram on `/go`, `src/features/instagram/{messages,messenger}`. A person copies and
  sends each one, at most 20 a day, one reminder. The step is logged as `dm`. Instagram's API cannot write to somebody
  who has not written first, so do not try to automate the first message.
- **LinkedIn:** `/linkedin` drafts and approves, `/go` sends. `src/features/linkedin/write.ts` writes by fixed rules from
  recent news or their website, at most 200 characters. One message for each company, a fact of kind `message.linkedin`:
  draft, approved, sent, accepted, done. Steps are logged as `linkedin`. Never read LinkedIn or send there by machine.
- **Reach out:** `/go`, one task at a time, no map. The order is in `src/features/go/queue.ts`.
  Phones install it from `src/app/manifest.ts`. The preview takes over what the same
  person did on another device (`pull` in `preview/saved.ts`).
- **Near me:** `/near`, the phone's first page, made for a salesperson who travels. Businesses around a town, a postcode or
  the phone's own location (`src/features/near/places.ts`), with whom to ask for, directions and a call. "My list" is the
  ordinary list named On the road, so anybody can add to it. Feedback is logged as a `visit` or a `call`; with a day to go
  back it moves to Later. The location is used for the answer and never kept. claude.ai has no location for pages, so the
  preview offers towns and postcodes only.
- **Spotlight:** the ranking behind Find. `src/features/spotlight/rank.ts` gives up to 100 points for fit, news,
  the person known, what our outreach taught us, size and reach, each with its reason. The chips are wishes that must all
  be true. Weights are at the top of the file.
- **Next Call:** a full-screen run through the calls in Reach out, `src/features/go/next-call.tsx`. It counts down from five,
  opens the phone's dialler, and the answer to "How did it go?" starts the next. A website is not told when a call ends
  or whether somebody answered, so that tap has to stay. Only in working hours there (`hours.ts`). The iPhone app in
  `../ios` has the same name and its own lists; it is a separate product.
- **Hosting:** ready, not deployed. `Dockerfile`, `../render.yaml`, `/api/health`, the owner's link in the log, adding
  `prospects.db` on Team, and nightly copies (`platform/backup.ts`). See "Put one shared copy online" in the README.
- **Instagram:** `/instagram`, a queue of accounts to look at. The rules are in `src/features/instagram/queue.ts`.
  Instagram refuses programs, so a person looks; do not read it by machine. Reviews are facts of kind `review.instagram`.
- **News:** `/news`, a newspaper about our outreach on one sheet. See "News".
- **Demo:** the preview has a terminal with Run demo, which plays the whole flow. See `preview/README.md`.
- **Web reader:** `/reader`: news about our companies, suggested emails, live readings, and a test of one website.
- **AI:** `/ai` shows what works in our outreach and which companies fit, and runs the engine. See "The engine".
- **Replies:** read from a connected Outlook inbox, or from a CSV file that Outlook exported.
- **Status:** nine statuses and a follow-up date for each company.
- **Dashboard:** for each country, counts by type, priority and status, and follow-ups due.
- **Research:** reads up to 6 pages of a company's website for contacts, news and refusals of email.
- **Outbound:** all six stages, with the follow-ups that are due.
- **Platform, Milestones 1 and 2:** one PostgreSQL database, in `platform/`, behind the API and every
  page. It runs inside the app, or on a server. See `BACKEND_ARCHITECTURE.md`.
- **History:** the company card shows the last 20 things that happened to its record.
- **v1:** `v1/` is a light version in one file, with its own saved data: a private page on claude.ai (slug
  `7a2ec51d-beb1-42d5-91b5-8207059597fd`). The user is testing it. Every morning a scheduled task builds the changes they
  sent from it, until they say it is ready. See `v1/README.md`.
- **Preview:** `preview/` builds the app as one page that needs no server.

## Not built yet

Reading replies from a Gmail inbox, an owner for each relationship, the industry map (`INDUSTRY-MAP.md`), reading ads or posts by machine,
an AI provider for messages, and typed requests such as "find 20 owners in Hamilton". In the platform: opportunities, engagements, projects, automation systems and
campaigns are tables only.

## Data model

PostgreSQL. Tables: `platform/migrations/`. To change one, add a migration; never edit an applied one.
What the pages use: `src/data/model.ts`, filled by `src/data/app-store.ts`.

On the pages a company goes by the map's id, which comes from its website address. The database has
an id of its own, and the store translates. `platform/stages.ts` joins the card's six statuses to the
database's; "replied" and "meeting" show as "Contacted" because the card has no button for them yet.

`preview/store.ts` is a second store, for the preview page only. Change both together: the tests in
`src/data/store.test.ts` run against each.

## Countries

`src/lib/countries.ts` holds what differs: states, the area to read, phone numbers and the map's
view. Each country's directory is read by itself, the first time somebody picks it, and monthly after
that. To add a country, add it there, look for directory sites to add to `SHARED` in
`src/lib/sites.ts` (many names on one website), and add its outlines to `preview/map-data`.
Lists, contacts and Outbound hold companies from every country. A website that serves two countries
is two companies. The column `province` also holds states.

The United States is too large to read at once. It has `openFirst` in `countries.ts`, so its states are opened
one by one by the engine or on the AI tab, and each has its own reading. The whole country is still
downloaded each time, so that a chain's locations are counted in every state.

## Accounts

- Nobody has a password: one local user, on this computer only. Somebody has, or `APP_URL` is set: everybody signs in.
  `platform/session.ts` decides, `platform/accounts.ts` does the rest.
- `store()` sends a stranger to `/sign-in`. **Every server action must call `store()` or `workspace()` first.**
- Background work uses `localStore()`, which is the first owner, or `memberStores()` for each mailbox.
- What a user connects is in `data/connections/<user>/`, through `features/connections/vault.ts` only.
- Hunter, Apollo, Calendly, the calendar and OneDrive were tested against stand-in servers, never the real ones.
- A bought address is kept in Australia and Canada only when a public page shows it (`connections/rules.ts`).
- The Meta Ad Library's API has only some kinds of ads, and LinkedIn forbids reading Sales Navigator, so both are links.

## News

- `features/news/`: `sources.ts` reads feeds and GDELT, `match.ts` finds our companies, `topics.ts` sorts, `suggest.ts`
  decides about emails, `refresh.ts` runs it. It is read when somebody presses the button, not by itself.
- A wrong match is worse than a missed one. The first real reading, 109,000 articles against 21,656 companies, gave 9 matches.
- Only a company in the headline can get an email. Trouble, such as a closure, never does.
- `/news` is `edition.ts` over the log: the best event leads, each company gets one story, and every line is counted or
  quoted. It holds what fits on one Letter page, so check the print when adding to it. The whole team sees it.
- GDELT gives the day that it saw an article. That is shown as "seen", never as the date of publication.

## The engine

`src/features/learning/` closes the loop between outreach and research.

- `learn.ts` is counting, without a server or a model: outcomes of our contacts, trends, the ranking of areas and
  the choice of websites. An area is a type of business in a region.
- `engine.ts` runs a round: learn, decide, open the region, read 200 websites, research the strong fits, and put
  the best on the list `AI picks`, which the campaign sends after the first 1,000. `instrumentation.ts` starts it with
  the app, and it looks every five minutes whether a round is due.
- A group is only called better or worse with 30 companies on each side and ranges that do not overlap.
  Otherwise it says that it is too early. A contact counts after 7 days or an answer.
- An area is judged by its latest round, because its best websites are read first.
- Every fourth round goes where least was read, in Australia or the United States. Otherwise the engine would only
  confirm what it knows.
- Australia weighs 1.5, the United States 1 and Canada 0.5 (`FOCUS`). That is the user's priority, not a finding.
- The trends compare one trait at a time. Two that go together, such as type and region, are not separated.
- It never sends. A stopped round is not logged, but what it read is kept.

## Sending email

- The app signs in to Gmail with an app password (`features/outreach/mail-account.ts`). It is kept in
  the user's folder in `data/connections`, readable by its user only, never in the database, a log or the browser.
- The preview has no password. `preview/shims/mail-account.ts` sends through the Gmail connection of
  whoever looks at it, and the artifact declares only `send_message`.
- `sendCompanyEmail` in `app/actions.ts` checks again on the server: no refusal, not marked as not a
  fit, an address that belongs to the company, and a reason why we may write (`REASONS`), which is
  stored with the log. Keep every new way of sending behind it.
- The campaign's rules are in `features/outreach/campaign.ts`: who is picked, which address, what counts
  as a name, and at most 50 emails a day. The server checks the limit, and that nobody gets two in a day.
- The page sends, so it has to stay open. Leaving it stops the batch. An error stops it too.
- Before a first email the company's website must have been read, because only that shows a refusal, and the domain must
  have a mail server (`mail-domain.ts`). A batch leaves such a company out and goes on.
- Until 2026-12-29 "No spam" beside a newsletter form was read as a refusal. All 66 recorded refusals were that. They
  stay blocked until a person decides.
- A client is an open `client` relationship; the prospect one ends as `won`.
- Outlook sends too when it is connected, through Microsoft's sign-in (`outlook.ts`). Tested against a
  stand-in server only, never against Microsoft. `replies.ts` decides what is an answer and what is a no.
- Still wanted: a business domain instead of a
  personal Gmail.
- The Australian line in the first template says that a co-founder is moving there. Change it in
  `templates.ts` when that has happened.

## Rules

- The map stays clean. It writes only to lists and to the company record.
- Points come only from `features/fit/score.ts`, and each one shows its evidence.
- Instagram, TikTok, LinkedIn and the Meta Ad Library are links. Their terms do not allow reading by
  machine.
- Today's 100 feeds Outbound. Only the top 10 get personal emails.
- Every fact has a source. Our own reading is labelled. "Could not be read" is not "nothing found".
- What the user changed or removed survives new research.
- Nothing is sent without the user approving it. Consent checks (CASL in Canada, the Spam Act 2003
  in Australia) come before any sending: a stated
  refusal (`refusesEmail`) always blocks, and a published address is not consent by itself.
- Web pages are read only through `Web` in `features/research/web.ts`: public addresses, robots.txt,
  one request a second. A site that refuses is left alone.
- No real company, person or list in this repository. It is public.

## Where things are

```
src/data/               model, app-store.ts, the directory (Overture Maps)
src/features/map/       map, filters
src/features/companies/ the shared record, tables, call list export
src/features/fit/       evidence, score, the five questions
src/features/pipeline/  statuses
src/features/outreach/  log, follow-ups, pin colours, templates, sending
src/features/dashboard/ counts
src/features/connections/ keys, services, background sync
src/features/news/      news and suggested emails
src/features/team/      accounts and progress
src/features/research/  reading websites; `Researcher` in runner.ts is where an AI plugs in
platform/               the database: migrations, API code, seed, import
src/app/                routes and server actions only
src/components/, lib/   shared interface parts, industries
```

## Run and check

`npm install`, `npm run build`, `npm start`, then http://localhost:3100. Before committing:
`npm run check` and `npm run build`, and look at changed pages at desktop width and 390px.

## The database

Nothing to install: it is in `data/platform`. Close the app before using a command on it.

| Command                                     | Does                                                                       |
| ------------------------------------------- | -------------------------------------------------------------------------- |
| `npm run platform -- status`                | Which migrations are applied                                               |
| `npm run platform -- up`                    | Adds what is missing. The app does this by itself                          |
| `npm run platform -- link`                  | A link for the owner: the first account on a server, or a new password     |
| `npm run platform -- growth`                | Counts for each organization                                               |
| `npm run platform -- import <prospects.db>` | Adds an earlier Prospect Map. Safe to repeat                               |
| `npm run platform -- seed`                  | A made-up "Sample organization". Safe to repeat                            |
| `npm run platform -- down`                  | Takes everything back. Refuses while there is data, unless `--delete-data` |

To use a server instead, `docker compose up -d` in this folder starts PostgreSQL 16 on this computer.
Then put these in `.env.local`, and give the commands the same settings:

```bash
export PLATFORM_DATABASE_URL=postgres://platform:platform@127.0.0.1:5433/platform
```

```bash
export PLATFORM_LOCAL_USER=owner@platform.example
```

What is in the database inside the app does not move there by itself.

`PLATFORM_DATA` and `PROSPECT_DB` point the app at another folder and another old file, for testing.
Tests run on a database inside the test. With `PLATFORM_TEST_DATABASE_URL`, a second, empty database
that is wiped on every run, they run on the server too.

### API shapes

JSON in and out, defined in `platform/schemas.ts`. Refusals are
`{ "error": { "code", "message", ... } }` with 401, 403, 404, 409, 415 or 422. Somebody in several
organizations picks one with the header `x-organization-id`.

| Route under `/api/platform`                             | Takes                                                                                   | Gives                                                                      |
| ------------------------------------------------------- | --------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `GET companies`                                         | `search`, `segment`, `country`, `province`, `relationship`, `status`, `limit`, `offset` | `{ items: Company[], total, limit, offset }`                               |
| `POST companies`                                        | `CompanyCreate`                                                                         | `CompanyDetail`. 409 `company_exists` with `companyId` for a known website |
| `GET companies/:id`                                     |                                                                                         | `CompanyDetail`: company, `relationships`, `contacts`, `lists`             |
| `PATCH companies/:id`                                   | `CompanyUpdate`, with `relationship` or `deleted`                                       | `CompanyDetail`                                                            |
| `GET companies/:id/contacts`                            |                                                                                         | `{ items: Contact[] }`                                                     |
| `POST companies/:id/contacts`, `PATCH contacts/:id`     | `ContactCreate`, `ContactUpdate`                                                        | `Contact`, with all CASL evidence                                          |
| `GET prospect-lists?date=`                              |                                                                                         | `ProspectList` with `entries`                                              |
| `POST prospect-lists`                                   | `{ type: "daily", listDate }` or `{ type: "custom", name }`                             | `ProspectList`, the existing one if there is one                           |
| `POST prospect-lists/:id/entries`                       | `{ companyId, isTop10Selected?, rank? }`                                                | `ProspectList`. 409 `list_full`, `top_full`, `already_in_list`             |
| `PATCH`, `DELETE prospect-lists/:id/entries/:companyId` | `{ isTop10Selected, rank? }`                                                            | `ProspectList`                                                             |

### Gaps

- The API gives no research, facts, score, answers or notes, and no overview of all lists. The pages
  do not need them, because they use the store. Another application would.
- The reason for an email is in the log only. It is not yet written to the contact's CASL evidence.
- A Gmail mailbox is not read, so a reply or a "no thanks" there has to be logged by hand.

## Known limits

- The fit rules were set for Canada and are used unchanged in Australia. Neither has been compared
  with real ads yet.
- An ad tag shows that ads are tracked, not that they run now. Tags can be hidden.
- Only businesses with a physical place are in the source, so online-only brands are missing.
- One business is one website. A franchise that shares a site counts as one, and a brand with two
  sites counts as two.
- Many sites name nobody with a job title. Some of the people found are not staff. Confirm a name.
- The website reader ignores `crawl-delay`, does not run JavaScript, and its words for titles and refusals are English.
- `npm audit` still reports `domutils` through `cheerio`, which reads websites: a page built for it could make reading
  slow or stop it. It exposes no data. `css-what` and `parse5` are pinned to fixed versions in `package.json`; a newer
  `domutils` or `css-select` breaks `cheerio` 1.2.0 (tried on 2026-12-30). Check for a new `cheerio`.

## Next session

The user's stages of 2026-12-30: 1 four sections and 2 one page for each prospect are built, and so is one pipeline (5).
Next, each after their go-ahead: 3 research that finds the decision-maker, 4 personal messages at the centre, 6 agents
behind the pages (no AI provider is chosen), 7 more analytics. Nothing is sent without a person's approval.

The loop to protect: Find shows a business, "Add to pipeline" makes it ready and puts it first on `/go`, an assigned person
reaches out and says what happened, and that comes back to the card, the bell, Pipeline and Performance.

The engine needs outcomes: the first batches of the campaign. The user's direction is
`INDUSTRY-MAP.md`; its first stage waits for their go-ahead. The aim is their
co-founder's move to Australia, to sell the product there.

Still worth doing before any email is written: check 20 high-priority companies in the Meta Ad
Library, answer the first question on each card, and change the weights if fewer than half run ads.
