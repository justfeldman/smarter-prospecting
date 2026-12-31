# Sales board

Finds businesses, reads their websites, and puts them on a kanban board the whole team shares.

**The board is the front page.** Selling happens on a column or on a card:

| Column    | What it is for                                                           | What moves a card on  |
| --------- | ------------------------------------------------------------------------ | --------------------- |
| New lead  | "Find leads" fills it: a kind of business and a town, or pasted websites | Call or write to them |
| Contacted | Trying until they answer. Each try sets the next date and is counted     | They replied          |
| Replied   | Booking a meeting                                                        | Meeting booked        |
| Meeting   | Showing samples                                                          | Won it                |
| Won       | Writes the brief for the people who make the videos                      |                       |
| Lost      | Keeps the reason. "Try again in 3 months" brings it back                 |                       |

On a card a person presses what happened, and the card moves, gets its next date and keeps the history. **Today** shows only the
cards that need somebody now. Each column says how many go on, and "Find leads" shows which kinds of business have replied and
bought, so the next search starts from what works.

## Emails and learning

**Emails** takes one prospect from research to an approved email: a sales angle with the facts behind it, a draft, a person who
changes, approves or throws it away, then "Open in Gmail" and "I sent it", which sets the follow-up. Nothing is sent by the board.
An email can be approved only with a sign-off that says who writes, from where, and how to say no. A business whose website refuses
sales email gets no draft.

**Learning** closes the loop. When somebody answers, buys or says no, the card asks why. From 10 outcomes, every new lead is
ranked by how businesses like it went, and the card shows the numbers behind that. This is counting (`public/learn.js`), and small
numbers move little. Accepted lessons, problems, answered emails and results a client agreed to share go into the next emails.

Drafts are written by Claude where `backend.askClaude` exists. The hosted app has none yet, because that needs a key on the server:
there each email starts from a standard text. Everything else works the same.

Businesses come from OpenStreetMap, and each one’s own website is read for ad tags, video, a phone number, published email
addresses and who runs it. That is done by fixed rules, not AI, and each reason links to the page it came from.

## Try it without any account

```bash
npm install
npm run demo
```

Everything is forgotten when it stops.

## Put it online

**Supabase** keeps the leads and the sign-ins.

1. Make a project at supabase.com.
2. SQL Editor, New query: paste all of `supabase/schema.sql`, then Run.
3. Authentication, Sign In / Providers: turn off "Allow new users to sign up".
4. Authentication, Users, Add user: one for each person, with "Auto confirm" on. They change the password after signing in, by
   pressing their name at the top.
5. Put each person on the team. In a new query, one line for each:

   ```sql
   insert into team select id, 'Robin' from auth.users where email = 'robin@sales.example';
   ```

**Vercel** runs the website.

1. Import this repository. Set **Root Directory** to `sales`.
2. Add two environment variables from Supabase (Project Settings, API Keys): `SUPABASE_URL` and
   `SUPABASE_PUBLISHABLE_KEY`. The second is meant to be public. **Never add the secret or service_role key**: nothing here
   needs it.
3. Deploy. After changing a variable, deploy again.

## How it is made

| Part                    | What it does                                                                                        |
| ----------------------- | --------------------------------------------------------------------------------------------------- |
| `public/`               | The page: plain HTML, CSS and JavaScript. It talks to Supabase as the person signed in              |
| `app/api/find`          | Asks OpenStreetMap for businesses                                                                   |
| `app/api/read`          | Reads one website and answers with a lead. The page asks for one at a time, so no request runs long |
| `reader/`               | The rules. Kinds of business are in `kinds.ts`, points in `lead.ts`                                 |
| `supabase/schema.sql`   | Tables, and who may do what. Only people in `team` see anything                                     |
| `test/fake-supabase.ts` | Stands in for Supabase in tests and in the demo, with the real database rules                       |

`web.ts`, `extract.ts`, `evidence.ts`, `names.ts`, `seniority.ts` and `sites.ts` in `reader/` came from Prospect Map (`bd/`). They
are copied so that this folder can move to its own repository.

## Know this

- OpenStreetMap is free, and does not list every business. Its servers are sometimes busy.
- A website that refuses robots is left alone and shown as not read.
- Names are read from websites. Check one before you call.
- A lead taken off the board is remembered, so a search does not bring it back.
- Leads are real companies and people. Never commit them.

```bash
npm run check
npm run build
```
