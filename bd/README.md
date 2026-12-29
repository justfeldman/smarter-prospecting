# Prospect Map

Finds the businesses most likely to buy video ad creative: they already make video, pay for ads and
need new ones all the time. It is a separate product from Smarter Prospecting, with its own data.

Picking up the work? Start with `docs/HANDOFF.md`. The database behind every page is described in
`docs/BACKEND_ARCHITECTURE.md`.

## Structure

| Page | Question it answers | State |
|---|---|---|
| Map (home) | Where are the businesses? | Built |
| Company card | What do we know, and do they need us? Overview, Outreach, Marketing, Contacts, Research | Built |
| Dashboard | Where should we spend our time? | Built |
| Companies, Contacts | Everything picked, and who decides | Built |
| Outbound | What are we doing about it? Today's 100, in six stages | Built |
| Email | Four templates, a test to yourself, and the campaign to the first 1,000 | Built |
| Clients | Who are we in touch with, and what comes next? | Built |
| AI | What works, where does the engine look next, and what did it find? | Built |

## How fit is scored

`src/features/fit/score.ts` holds every rule. A quick check reads a company's home page and scores
five questions out of 100: paid acquisition (35), existing content (20), constant need for new ads
(15), commercial opportunity (15) and testing bottleneck (15). Each point shows what was seen and
where. Agencies are read for what they sell, because their own site does not show their clients' ads.

- High is 60 or more, medium 35 or more. A chain of 31 or more loses 25 points.
- The bottleneck cannot be seen from outside, so it stays at 0 until you answer it.
- Your answers replace our estimate. A site that could not be read has no score, not a low one.

Rules that later work keeps:

- **One company, one record.** Everything hangs off `companies.id`.
- **The map stays clean.** It finds, checks and picks. Campaign work is in Outbound.
- **Today's 100 is a shared list.** The top 10 get a personal pitch.
- Nothing is sent without a person approving it, and not before consent and unsubscribe rules
  (CASL in Canada, the Spam Act in Australia) are handled.
- Never invent a fact. An ad tag is not proof of spending, and Instagram is not proof of footage.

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

The map shows one country at a time: Canada or Australia. The first time you pick one, it downloads
the 40,000 to 50,000 businesses there that have their own website from Overture Maps, a free and open map of the world's places, and reads it again monthly. Free webmail addresses
are left out because they are often personal. The map background comes from OpenFreeMap. Neither
needs an account.

Everything is in a PostgreSQL database inside the app, in the folder `data`. There is nothing to
install or start for it. To back it up, close the app and copy the folder. Git ignores it, because
this repository is public.

Coming from an earlier version? Put your `data/prospects.db` in the new app's `data` folder before
the first start. Its businesses, lists, statuses, contacts and notes are brought over once, and the
file is left as it was.

To send email, open Email and connect a Gmail account. Google makes an app password for that at
https://myaccount.google.com/apppasswords (it needs 2-Step Verification). It opens the whole mailbox,
so it stays in `data/email-account.json` on this computer; a backup of `data` contains it too.

`npm run check` runs lint, types and tests, which use fictional companies.

`preview/` builds the same app as a page to click through without installing anything.

## The engine

The AI tab grows the database by itself. Turn it on there and leave the app running. A round learns from the
answers and the websites so far, chooses an area, opens it when it is new, reads up to 200 websites and passes the
best companies to the campaign. Every fourth round goes where we know least. It never sends an email.

Canada and Australia are read whole. The United States is opened state by state, California first.

## Outlook

Replies log themselves when Outlook is connected on the Email page. Microsoft wants the app registered once:

1. Go to [entra.microsoft.com](https://entra.microsoft.com), App registrations, New registration.
2. Name it, and allow accounts in any organization and personal Microsoft accounts.
3. Under Authentication, turn on "Allow public client flows".
4. Under API permissions, add the delegated Microsoft Graph permissions `User.Read`, `Mail.Read` and `Mail.Send`.
5. Copy the application (client) ID to the Email page. It is not a password.

Use the mailbox of your own business, not one that an employer owns. Without a registration, export the inbox from
Outlook as a CSV file and choose it on the same page.
