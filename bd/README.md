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
| Check in | Say or type what happened with any business; it files it, sets the follow-up and shows what was learned | Built |
| Instagram | Which accounts should we look at next? A person opens each one, writes down what they see and saves it as a good lead, a maybe or not for us | Built |
| News | What happened with the companies we contacted? A one-page newspaper to print, for a day, a week or a month | Built |
| Web reader | What is in the news about our companies, who is that a reason to write to, and what do we read? | Built |
| Connections | Which of my own tools are signed in? Outlook, Gmail, Calendly, Hunter, Apollo | Built |
| Team | Who works here, and how is it going? | Built |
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

Open http://localhost:3100. Without accounts it answers only on this computer, and there is nothing to sign in to.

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

To send email, open Connections and connect Outlook or a Gmail account. Google makes an app password for that at
https://myaccount.google.com/apppasswords (it needs 2-Step Verification). It opens the whole mailbox,
so it stays in a file under `data/connections` on this computer; a backup of `data` contains it too.

`npm run check` runs lint, types and tests, which use fictional companies.

`preview/` builds the same app as a page to click through without installing anything.

## Accounts

Accounts are optional. On Team, the owner makes the first one; what was done before stays theirs. From then on everybody
signs in. The owner makes an invitation link there for each person and passes it on. It works once, for seven days.
Members have their own mailbox, keys and sender details, and see their own progress. The owner sees everybody's.

Forgot the password? Close the app, and this prints a new link for the owner:

```bash
npm run platform -- link
```

### Put one shared copy online

For people on other computers and phones. `../render.yaml` describes the copy for [render.com](https://render.com): one
server with 2 GB of memory in Oregon and a 4 GB disk, about $26 US a month in December 2026.

1. Open [render.com/deploy](https://render.com/deploy?repo=https://github.com/justfeldman/smarter-prospecting), make an
   account and apply what it shows. It reads `render.yaml` from the default branch. If the link does not work, choose
   New, then Blueprint, and connect this repository. The first start takes a few minutes.
2. Open the service's Logs and look for "Make the owner's account here". Open that link and choose a password. The link
   works once; until there is an account, every start prints a new one.
3. On Team, add your `prospects.db` file under "Your data". It goes straight to your server, never through GitHub.
4. Still on Team, make an invitation link for each person and send it to them yourself.
5. Everybody connects their own mailbox under Connections, and fills in "About you" under Email.

A new version goes live when you press Manual Deploy; the app is away for a minute meanwhile. Run one server only: the
database is inside it. `TZ` in `render.yaml` says whose midnight starts a new day.

**On a phone:** open the address in Safari or Chrome and choose "Add to Home Screen". It opens on Near me.

**Copies:** every night the app makes a copy of the database and keeps three. The owner downloads the latest on Team.
Render also keeps a daily snapshot of the disk for a week. To go back to a copy, stop the app, unpack the file and put
its `platform` folder in place of the one in `/data`. Mailbox keys are not in it, so connect mailboxes again.

Another host works too: run `Dockerfile` on one server that is always on, with a disk at `/data`, HTTPS in front that
passes on the `Host` header, and `APP_URL` set to the address. With an address set, nobody gets in without signing in.

## On the road

**Near me** is the first page on a phone. Type a town or postcode, or press "Use my location", and it lists the closest
businesses with the person to ask for, directions and a call button. Add the good ones to My list. After a visit, tap how
it went and write what they said: it is saved on the company's card for the whole team, and comes back on the day you
choose. The team can fill the same list from a computer: it is the list named On the road.

## LinkedIn and the phone

On LinkedIn, the app picks people who run a company or its marketing and drafts a short invitation from what it found:
recent news first, with its source. You change it, add the link of their page and approve it. On the phone, To do shows
one task at a time: copy the words, open their page, send, and say that you did. After an invitation it asks whether they
accepted, and then has the next message ready. Replies, follow-ups and calls are in the same list.

**Start Next Call** calls the people in that list one after another. It shows who is next and what to say, counts down
from five and opens the dialler. After you hang up, one tap says how it went, saves it and starts the next call. It
leaves out companies where it is not a weekday between 9 and 5. An iPhone may ask you to confirm each call.

The app never reads LinkedIn or sends anything there. LinkedIn forbids both, so a person does it by hand.

## Web reader

"Get the latest news" reads fourteen trade publications and GDELT, a free index of the world's online news. No key is
needed. Rules match the articles to our companies: a web address, or the name with a place. An article with good news in
its headline gets a suggested email. A person reads and sends it. "Check how we read a website" shows every request and every decision for one site.

## The engine

The AI tab grows the database by itself. Turn it on there and leave the app running. A round learns from the
answers and the websites so far, chooses an area, opens it when it is new, reads up to 200 websites and passes the
best companies to the campaign. Every fourth round goes where we know least. It never sends an email.

Canada and Australia are read whole. The United States is opened state by state, California first.

## Outlook

Replies and meetings log themselves when Outlook is connected on the Connections page, and a file for Excel is kept
up to date in OneDrive. Microsoft wants the app registered once:

1. Go to [entra.microsoft.com](https://entra.microsoft.com), App registrations, New registration.
2. Name it, and allow accounts in any organization and personal Microsoft accounts.
3. Under Authentication, turn on "Allow public client flows".
4. Under API permissions, add the delegated Microsoft Graph permissions `User.Read`, `Mail.Read`, `Mail.Send`,
   `Calendars.ReadBasic` and `Files.ReadWrite.AppFolder`.
5. Copy the application (client) ID to the Connections page. It is not a password, and the rest of
   the team does not need to do this again.

Use the mailbox of your own business, not one that an employer owns. Without a registration, export the inbox from
Outlook as a CSV file and choose it on the Email page.
