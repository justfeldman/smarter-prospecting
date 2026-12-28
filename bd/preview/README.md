# Preview

Builds the app as a page that runs in a browser alone, to click through without installing it. It
is the same code: `shims/` stand in for Next.js, SQLite's file and the server, and nothing here is
used by the app. It cannot read websites, so it carries a snapshot of checks made by the app.

```bash
npm run preview -- <database> <folder>
```

The folder then holds the page and real companies, so keep it out of this public repository.
