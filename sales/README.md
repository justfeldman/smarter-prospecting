# Sales board

Finds businesses, reads their websites, and puts them on a kanban board the whole team shares.

1. **Find leads**: choose a kind of business and a town, or paste websites. Businesses come from OpenStreetMap. Each
   one's own website is read for ad tags, video, a phone number and who runs it.
2. **Board**: every lead starts in New lead, then moves to Contacted, Replied, Meeting, Won or Lost.
3. **One lead**: who to ask for, what to say, owner, follow-up date, worth, notes, and history.

It sends nothing by itself. Everything is found by fixed rules, not AI, and each reason links to the page it came from.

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
