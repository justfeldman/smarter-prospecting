/**
 * Brings businesses from Prospect Map's own file into the platform: every business whose website
 * was read, or that a person saved, noted or gave a status. It can run again at any time: it adds
 * what is new, fills in blanks, and never undoes a person's change.
 *
 * Usage: node platform/import-prospect-map.ts <prospects.db> "<organization>"
 */
import { DatabaseSync } from "node:sqlite";
import type pg from "pg";
import type { Evidence, SavedFindings } from "../src/data/model.ts";
import { siteOf } from "../src/data/directory.ts";
import { connect, type Db, transaction } from "./db.ts";
import { LIST_LIMIT, TOP_LIMIT } from "./schemas.ts";
import { ensureOrganization } from "./seed.ts";

type Row = Record<string, string | number | null>;
type Fact = {
  company: string;
  method: string;
  kind: string;
  content: string;
  url: string;
  stated: string | null;
};

const STATUS: Record<string, string> = { notFit: "not_a_fit" };

export async function importProspectMap(
  pool: pg.Pool,
  file: string,
  organizationName: string,
  user: string,
): Promise<{ added: number }> {
  const source = new DatabaseSync(file, { readOnly: true });
  const read = (sql: string) => source.prepare(sql).all() as Row[];
  try {
    // One moment in time, in case the app is writing.
    source.exec("BEGIN");
    return await transaction(pool, async (db) => {
      const organization = await ensureOrganization(
        db,
        organizationName,
        user,
        "Owner",
      );
      // One import at a time.
      await db.query("SELECT 1 FROM organizations WHERE id = $1 FOR UPDATE", [
        organization,
      ]);
      const added = await companies(db, organization, read);
      await people(db, organization, read);
      await research(db, organization, read);
      await choices(db, organization, read);
      await db.query("DROP TABLE known");
      return { added };
    });
  } finally {
    source.close();
  }
}

/** Runs a statement over rows, which it sees as the table `rows` with the columns given. */
const each = (
  db: Db,
  columns: string,
  rows: unknown[],
  sql: string,
  organization?: string,
) =>
  db.query(
    sql.replace("$rows", `jsonb_to_recordset($1::jsonb) AS rows (${columns})`),
    organization
      ? [JSON.stringify(rows), organization]
      : [JSON.stringify(rows)],
  );

async function companies(
  db: Db,
  organization: string,
  read: (sql: string) => Row[],
): Promise<number> {
  const rows =
    read(`SELECT id, name, segment, activity, locations, phone, website, email, address,
      city, province, lat, lng FROM companies WHERE id IN (
        SELECT company_id FROM checks WHERE status = 'done'
        UNION SELECT company_id FROM research WHERE status = 'done'
        UNION SELECT company_id FROM list_companies UNION SELECT company_id FROM pipeline
        UNION SELECT company_id FROM answers UNION SELECT company_id FROM notes
        UNION SELECT company_id FROM contacts)`).map((row) => ({
      ...row,
      site: siteOf(row.website as string | null),
    }));
  // Which of our companies each of theirs is: by their id, else by website, else a new one.
  await db.query(
    "CREATE TEMP TABLE known (external_id text PRIMARY KEY, company_id uuid NOT NULL, is_new boolean NOT NULL)",
  );
  await each(
    db,
    "id text, site text",
    rows,
    `INSERT INTO known SELECT rows.id, coalesce(own.company_id, web.company_id, gen_random_uuid()),
       own.company_id IS NULL AND web.company_id IS NULL
     FROM $rows
     LEFT JOIN company_identifiers own ON own.organization_id = $2
       AND own.source = 'prospect-map' AND own.external_id = rows.id
     LEFT JOIN company_identifiers web ON web.organization_id = $2
       AND web.source = 'website' AND web.external_id = rows.site`,
    organization,
  );
  await each(
    db,
    `id text, name text, segment text, activity text, locations integer, phone text, website text,
     email text, address text, city text, province text, lat float8, lng float8`,
    rows,
    `INSERT INTO companies AS c (id, organization_id, name, segment, activity, locations, phone,
       website, email, address, city, province, latitude, longitude)
     SELECT known.company_id, $2, name, segment, activity, locations, phone, website, lower(email),
       nullif(address, ''), city, province, lat, lng
     FROM $rows JOIN known ON known.external_id = rows.id
     ON CONFLICT (id) DO UPDATE SET
       phone = coalesce(c.phone, excluded.phone), email = coalesce(c.email, excluded.email),
       address = coalesce(c.address, excluded.address)
     WHERE (c.phone IS NULL AND excluded.phone IS NOT NULL)
       OR (c.email IS NULL AND excluded.email IS NOT NULL)
       OR (c.address IS NULL AND excluded.address IS NOT NULL)`,
    organization,
  );
  await each(
    db,
    "id text, site text",
    rows,
    `INSERT INTO company_identifiers (organization_id, source, external_id, company_id)
     SELECT $2, source, value, known.company_id
     FROM $rows JOIN known ON known.external_id = rows.id
     CROSS JOIN LATERAL (VALUES ('prospect-map', rows.id), ('website', rows.site)) v (source, value)
     WHERE value IS NOT NULL ON CONFLICT DO NOTHING`,
    organization,
  );
  const { rowCount } = await db.query(
    `INSERT INTO activities (organization_id, company_id, type, summary)
     SELECT $1, company_id, 'change', 'Added from Prospect Map' FROM known WHERE is_new`,
    [organization],
  );
  return rowCount ?? 0;
}

async function people(
  db: Db,
  organization: string,
  read: (sql: string) => Row[],
): Promise<void> {
  await each(
    db,
    `company text, name text, title text, email text, phone text, source text, edited integer,
     removed integer, at timestamptz`,
    read(`SELECT p.company_id AS company, p.name, p.title, p.email, p.phone,
        p.source_url AS source, p.is_edited AS edited, p.is_removed AS removed, r.finished_at AS at
      FROM contacts p LEFT JOIN research r ON r.company_id = p.company_id`),
    // A published address is recorded as that, and not as permission.
    `INSERT INTO contacts AS c (organization_id, company_id, name, title, email, phone, source,
       collected_at, casl_basis, casl_evidence_url, is_edited, deleted_at)
     SELECT DISTINCT ON (known.company_id, lower(name)) $2, known.company_id, name, title,
       lower(email), phone, coalesce(rows.source, 'Added by hand in Prospect Map'),
       CASE WHEN rows.source IS NOT NULL THEN at END,
       CASE WHEN email IS NOT NULL AND rows.source IS NOT NULL
         THEN 'published_address_unverified' ELSE 'none_recorded' END::casl_basis,
       CASE WHEN email IS NOT NULL THEN rows.source END,
       edited = 1, CASE WHEN removed = 1 THEN now() END
     FROM $rows JOIN known ON known.external_id = rows.company
     ORDER BY known.company_id, lower(name), edited DESC
     ON CONFLICT (company_id, lower(name)) DO UPDATE SET title = excluded.title,
       email = excluded.email, phone = excluded.phone, source = excluded.source,
       collected_at = excluded.collected_at, casl_basis = excluded.casl_basis,
       casl_evidence_url = excluded.casl_evidence_url, is_edited = excluded.is_edited,
       deleted_at = excluded.deleted_at
     WHERE NOT c.is_edited AND c.deleted_at IS NULL AND NOT c.suppressed
       AND c.unsubscribed_at IS NULL
       AND (c.title, c.email, c.phone, c.source, c.collected_at, c.is_edited, c.deleted_at)
         IS DISTINCT FROM (excluded.title, excluded.email, excluded.phone, excluded.source,
           excluded.collected_at, excluded.is_edited, excluded.deleted_at)`,
    organization,
  );
}

async function research(
  db: Db,
  organization: string,
  read: (sql: string) => Row[],
): Promise<void> {
  const checks = read("SELECT * FROM checks WHERE status <> 'queued'");
  const readings = read("SELECT * FROM research WHERE status <> 'queued'");
  const runs = [
    ...checks.map((row) => ({ ...row, method: "home-page-check" })),
    ...readings.map((row) => ({ ...row, method: "website-rules" })),
  ];
  const facts: Fact[] = [];
  const refusals: { company: string; email: string | null; proof: string }[] =
    [];
  for (const row of checks)
    for (const { kind, quote, url } of JSON.parse(
      (row.evidence as string | null) ?? "[]",
    ) as Evidence[])
      facts.push({
        company: row.company_id as string,
        method: "home-page-check",
        kind,
        content: quote,
        url,
        stated: null,
      });
  for (const row of readings) {
    if (!row.findings) continue;
    const company = row.company_id as string;
    const found = JSON.parse(row.findings as string) as SavedFindings;
    const add = (
      kind: string,
      content: string,
      url: string,
      stated: string | null = null,
    ) =>
      facts.push({
        company,
        method: "website-rules",
        kind,
        content,
        url,
        stated,
      });
    if (found.about) add("about", found.about.text, found.about.url);
    for (const { address, url } of found.emails) add("email", address, url);
    for (const { title, url, date } of found.news)
      add("news", title, url, date);
    if (found.refusesEmail) {
      const { text, url } = found.refusesEmail;
      add("refusesEmail", text, url);
      // Null stands for the addresses that we hold for the company already.
      for (const email of [null, ...found.emails.map((e) => e.address)])
        refusals.push({ company, email, proof: `“${text}” ${url}` });
    }
  }
  // A run that is there already brings nothing, so only new ones get their facts.
  await db.query(
    "CREATE TEMP TABLE new_runs (id uuid, company_id uuid, method text) ON COMMIT DROP",
  );
  await each(
    db,
    "company_id text, method text, status text, reason text, finished_at timestamptz",
    runs,
    `WITH added AS (
       INSERT INTO research_runs (organization_id, company_id, method, status, reason, finished_at)
       SELECT $2, known.company_id, method, status, reason, finished_at
       FROM $rows JOIN known ON known.external_id = rows.company_id
       ON CONFLICT DO NOTHING RETURNING *),
     noted AS (
       INSERT INTO activities (organization_id, company_id, type, summary, occurred_at)
       SELECT $2, company_id, 'research_run',
         CASE status WHEN 'done' THEN 'Website read' ELSE 'Website could not be read: ' || reason END,
         finished_at
       FROM added)
     INSERT INTO new_runs SELECT id, company_id, method FROM added`,
    organization,
  );
  await each(
    db,
    "company text, method text, kind text, content text, url text, stated date",
    facts,
    `INSERT INTO facts (organization_id, company_id, research_run_id, kind, origin, content,
       source_url, stated_on)
     SELECT $2, n.company_id, n.id, kind, 'source', content, url, stated
     FROM $rows JOIN known ON known.external_id = rows.company
     JOIN new_runs n ON n.company_id = known.company_id AND n.method = rows.method`,
    organization,
  );
  await each(
    db,
    "company text, email text, proof text",
    refusals,
    `INSERT INTO email_suppressions (organization_id, email, reason, evidence)
     SELECT DISTINCT ON (address) $2, address, 'refused', proof
     FROM $rows JOIN known ON known.external_id = rows.company
     CROSS JOIN LATERAL (
       SELECT lower(rows.email) AS address
       UNION SELECT email FROM companies WHERE id = known.company_id
       UNION SELECT email FROM contacts WHERE company_id = known.company_id) a
     WHERE address IS NOT NULL ORDER BY address ON CONFLICT DO NOTHING`,
    organization,
  );
}

/** What a person decided: statuses, answers, notes and lists. */
async function choices(
  db: Db,
  organization: string,
  read: (sql: string) => Row[],
): Promise<void> {
  // Only a business somebody picked is a prospect. The others are just known.
  await each(
    db,
    "company text, status text, next date",
    read(`SELECT c.id AS company, coalesce(p.stage, 'new') AS status, p.follow_up AS next
      FROM companies c LEFT JOIN pipeline p ON p.company_id = c.id
      WHERE p.stage IS NOT NULL OR c.id IN (SELECT company_id FROM list_companies)`).map(
      (row) => ({ ...row, status: STATUS[row.status!] ?? row.status }),
    ),
    `INSERT INTO company_relationships (organization_id, company_id, kind, status, next_step_on)
     SELECT $2, known.company_id, 'prospect', status, next
     FROM $rows JOIN known ON known.external_id = rows.company
     WHERE NOT EXISTS (SELECT 1 FROM company_relationships r
       WHERE r.company_id = known.company_id AND r.kind = 'prospect')`,
    organization,
  );
  await each(
    db,
    "company_id text, question text, answer text",
    read("SELECT * FROM answers"),
    `INSERT INTO facts (organization_id, company_id, kind, origin, content)
     SELECT $2, known.company_id, 'answer.' || question, 'user', answer
     FROM $rows JOIN known ON known.external_id = rows.company_id
     WHERE answer IS DISTINCT FROM (SELECT f.content FROM facts f
       WHERE f.company_id = known.company_id AND f.kind = 'answer.' || question
       ORDER BY f.created_at DESC LIMIT 1)`,
    organization,
  );
  await each(
    db,
    "company_id text, text text",
    read("SELECT * FROM notes WHERE trim(text) <> ''"),
    `INSERT INTO activities (organization_id, company_id, type, summary)
     SELECT $2, known.company_id, 'note', text
     FROM $rows JOIN known ON known.external_id = rows.company_id
     WHERE NOT EXISTS (SELECT 1 FROM activities a
       WHERE a.company_id = known.company_id AND a.type = 'note' AND a.summary = text)`,
    organization,
  );
  await each(
    db,
    "name text, daily integer",
    read("SELECT name, is_daily AS daily FROM lists"),
    `INSERT INTO prospect_lists (organization_id, name, type, list_date, max_companies, max_top)
     SELECT $2, name, CASE daily WHEN 1 THEN 'daily' ELSE 'custom' END,
       CASE daily WHEN 1 THEN name::date END, CASE daily WHEN 1 THEN ${LIST_LIMIT} END, ${TOP_LIMIT}
     FROM $rows ON CONFLICT DO NOTHING`,
    organization,
  );
  await each(
    db,
    "list text, company_id text, top integer",
    read(`SELECT l.name AS list, c.company_id, c.is_top AS top
      FROM list_companies c JOIN lists l ON l.id = c.list_id`),
    // Those that are there already are left out here, since the limits are counted first.
    `INSERT INTO prospect_list_entries
       (organization_id, prospect_list_id, company_id, is_top_10_selected)
     SELECT $2, l.id, known.company_id, top = 1
     FROM $rows JOIN known ON known.external_id = rows.company_id
     JOIN prospect_lists l ON l.organization_id = $2 AND lower(l.name) = lower(rows.list)
     WHERE NOT EXISTS (SELECT 1 FROM prospect_list_entries e
       WHERE e.prospect_list_id = l.id AND e.company_id = known.company_id)`,
    organization,
  );
}

if (import.meta.main) {
  const [file, organization] = process.argv.slice(2);
  const user = process.env.PLATFORM_LOCAL_USER;
  if (!file || !organization || !user) {
    console.error(
      'Usage: node platform/import-prospect-map.ts <prospects.db> "<organization>", with PLATFORM_LOCAL_USER set',
    );
    process.exit(1);
  }
  const pool = connect();
  try {
    const { added } = await importProspectMap(pool, file, organization, user);
    console.log(`${added} new companies`);
  } finally {
    await pool.end();
  }
}
