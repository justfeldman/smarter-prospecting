# Prospect Map

Business development app for an AI consulting business. It is a separate product from Smarter
Prospecting: it has its own data and shares no lists with it.

Picking up the work? Start with `docs/HANDOFF.md`. The plan for a shared hosted database is in
`docs/PLATFORM-BRIEF.md`.

## Structure

| Page | What it does | State |
|---|---|---|
| Map (home) | Find and pick businesses. No campaign tools here. | Built |
| Companies | Every picked business, and its record with research, contacts and notes | Built |
| Contacts | Decision-makers | Built |
| Outbound | Today's 100, in six stages | Stages 1 and 2, Source and Research |
| Templates, Resources, Analytics | Pitches, material, results | Not built |

Rules that later work keeps:

- **One company, one record.** Everything about a company hangs off `companies.id`: lists now;
  research, contacts, emails and history later. Every page opens `/companies/[id]`.
- **Today's 100 is a shared list.** The map fills it and Outbound works from it. It is an ordinary
  list named by its date, limited to `DAILY_TARGET`.
- The top 10 get personal emails. The rest stay in Companies for later.
- Nothing is sent without a person approving it, and not before consent and unsubscribe rules
  (CASL) are handled.
- Never invent a fact. Suggestions by industry are labelled as ours.

Next: ranking, writing and approving; templates and resources; sending
and replies with CRM history; analytics.

## Run it

Needs Node.js 22.18 or newer. In this folder, the first time:

```bash
npm install
```

```bash
npm run build
```

Then, each time:

```bash
npm start
```

Open http://localhost:3100. It answers only on this computer, because it has no sign-in.

The first visit downloads about 14,600 listings from the City of Mississauga's open Business
Directory, and reads it again monthly. Free webmail addresses are left out because they are often
personal. The map background comes from OpenFreeMap. Neither needs an account.

Your lists are in `data/prospects.db`. Back that file up. Git ignores it, because this repository
is public.

`npm run check` runs lint, types and tests, which use fictional companies.
