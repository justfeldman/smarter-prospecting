/** Usage: node preview/build.mjs <database> <output folder> */
import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";

const here = import.meta.dirname;
const [database, out] = process.argv.slice(2).map((path) => resolve(path));
mkdirSync(out, { recursive: true });

const db = new DatabaseSync(database, { readOnly: true });
const lines = (rows) =>
  `[\n${rows.map((r) => JSON.stringify(r)).join(",\n")}\n]\n`;
const COLUMNS =
  "id name country segment activity locations phone website email address city province lng lat".split(
    " ",
  );
const readAt = Object.fromEntries(
  db
    .prepare("SELECT country, max(seen_at) AS at FROM companies GROUP BY 1")
    .all()
    .map(({ country, at }) => [country, at]),
);
const latest = db.prepare(
  `SELECT ${COLUMNS} FROM companies WHERE country = ? AND seen_at = ?`,
);
const companies = Object.entries(readAt)
  .flatMap((reading) => latest.all(...reading))
  .map((c) => ({ ...c, lng: +c.lng.toFixed(5), lat: +c.lat.toFixed(5) }));
writeFileSync(
  `${out}/companies.json`,
  lines([COLUMNS, ...companies.map((c) => COLUMNS.map((k) => c[k]))]),
);
const rows = (sql) =>
  db
    .prepare(sql)
    .all()
    .map((row) => Object.values(row));
writeFileSync(
  `${out}/snapshot.json`,
  JSON.stringify({
    readAt,
    checks: rows("SELECT * FROM checks WHERE status <> 'queued'"),
    research: rows("SELECT * FROM research WHERE status <> 'queued'"),
    contacts: rows(
      "SELECT company_id, name, title, email, source_url FROM contacts WHERE is_edited = 0 AND is_removed = 0 ORDER BY id",
    ),
  }),
);

const shim = (name) => `${here}/shims/${name}`;
const ALIASES = {
  "next/link": shim("next.tsx"),
  "next/navigation": shim("next.tsx"),
  "next/server": shim("next.tsx"),
  "next/cache": shim("next.tsx"),
  "next/dynamic": shim("dynamic.ts"),
  "node:sqlite": shim("sqlite.ts"),
  "@/data/store": `${here}/store.ts`,
  "@/features/research/runner": shim("runner.ts"),
  "@/features/outreach/mail-account": shim("mail-account.ts"),
  "@/lib/environment": shim("environment.ts"),
};
const MAP_FILES = [
  "land.json",
  "roads.json",
  "cities.json",
  "bold.pbf",
  "regular.pbf",
];
await build({
  entryPoints: [`${here}/main.tsx`],
  outfile: `${out}/app.js`,
  bundle: true,
  minify: true,
  format: "esm",
  target: "es2023",
  jsx: "automatic",
  loader: { ".pbf": "binary" },
  define: {
    "process.env.NODE_ENV": '"production"',
  },
  external: ["fs", "node:fs", "path", "crypto", "node:crypto"],
  tsconfig: `${here}/../tsconfig.json`,
  plugins: [
    {
      name: "preview",
      setup(on) {
        on.onResolve({ filter: /.*/ }, ({ path }) => {
          if (ALIASES[path]) return { path: ALIASES[path] };
          if (MAP_FILES.includes(path))
            return { path: `${here}/map-data/${path}` };
          // Used only from the stylesheet that is copied below.
          if (path.endsWith("maplibre-gl.css"))
            return { path, namespace: "empty" };
        });
        on.onLoad({ filter: /.*/, namespace: "empty" }, () => ({
          contents: "",
        }));
      },
    },
  ],
});
copyFileSync(`${here}/index.html`, `${out}/index.html`);
copyFileSync(
  `${here}/../public/map/maplibre-gl-worker.mjs`,
  `${out}/map-worker.js`,
);
writeFileSync(
  `${here}/preview.css`,
  '@import "maplibre-gl/dist/maplibre-gl.css" layer(base);\n@import "../src/app/globals.css";\n@source "../src";\n@source "./";\n',
);
execFileSync(
  `${here}/../node_modules/.bin/tailwindcss`,
  ["-i", `${here}/preview.css`, "-o", `${out}/app.css`, "--minify"],
  { cwd: `${here}/..`, stdio: "inherit" },
);
console.log(`${companies.length} companies in ${out}`);
