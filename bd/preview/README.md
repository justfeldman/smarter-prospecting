# Preview

Builds the app as a page that runs in a browser alone, to click through without installing it. It
is the app's own pages: `shims/` stand in for Next.js and the server, and nothing here is used by the
app. `store.ts` keeps the data in SQLite in the browser's memory, since a page alone has no database
server; it passes the same tests as the app's store. The page cannot read websites, so it carries a
snapshot of checks. `<database>` is a `prospects.db` from before the platform database.

```bash
npm run preview -- <database> <folder>
```

`npm run preview -- code <folder>` builds the app without the data, for a page that has its data already.

The user sends three changes to the front end a day from a page of their own. `screens.mjs` makes the pictures for it:
`node preview/screens.mjs <address of the preview> <folder>`. The pictures show real companies: keep them out of the
repository.

A page may hold a file of 32 MB at most. With Canada, Australia and California the list of businesses is 31 MB, so
more states need the app itself.

`demo.tsx` is the terminal at the bottom. Run demo presses the app's own buttons for a made-up business: ask, pipeline,
news, email, reply, meeting, report. While it is on, `demo.isOn` keeps every email and every saved change off. Clear demo
takes the business out again. If a button changes its words, run the demo.

The folder then holds the page and real companies, so keep it out of this public repository.
