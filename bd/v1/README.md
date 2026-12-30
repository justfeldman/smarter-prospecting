# Prospect Map v1

A light version for testing, in one file: `index.html`. It leaves the full app alone.

- **Next**: one business, who to ask for, what to say, why them, and six buttons for what happened.
- **My list**: everybody contacted, by status, with the day to go back.
- **Change something**: tap a part, write what should be different, send. Three a day.

It runs as a private page on claude.ai (slug in `docs/HANDOFF.md`), which keeps what a person does in the page's own
database: `prospects/<id>` `{status, next, log}`, `changes/<day>_<slot>` and `state/plan` `{ready}`. It sends nothing by
itself, and nothing saved here reaches the full app.

`node v1/make-data.ts <copy of prospects.db> <folder>` writes `prospects.json`: the best 100 of each country with a
phone number and a named person, chosen and worded by the app's own rules. It holds real companies, so it is never
committed. The copy in use is beside the page on claude.ai.
