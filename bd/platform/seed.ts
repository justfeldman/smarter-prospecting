/**
 * Made-up companies to try the platform with, in an organization of their own. Running it again
 * changes nothing. Usage: node platform/seed.ts
 */
import type pg from "pg";
import { connect, type Db, transaction } from "./db.ts";
import { LIST_LIMIT, TOP_LIMIT } from "./schemas.ts";

export const SAMPLE = {
  organization: "Sample organization",
  user: "sample.user@platform.example",
  day: "2026-01-05",
  customList: "Sample favourites",
};

const FIRST =
  "Amber,Birch,Cobalt,Dune,Ember,Fable,Glade,Harbour,Indigo,Juniper";
const LAST =
  "Outfitters,Skin Studio,Creative,Fitness,Jewellers,Home,Cycles,Kids,Roastery,Active,Apparel";
/** 110 names, more than one day's list holds. */
const NAMES = LAST.split(",").flatMap((last) =>
  FIRST.split(",").map((first) => `${first}wick ${last}`),
);

export async function seed(pool: pg.Pool): Promise<void> {
  await transaction(pool, async (db) => {
    const organization = await ensureOrganization(
      db,
      SAMPLE.organization,
      SAMPLE.user,
      "Sample User",
    );
    const companies: string[] = [];
    for (const [index, name] of NAMES.entries())
      companies.push(await company(db, organization, index, name));

    const contacts = [
      // Said no: must stay out of every mailing.
      [
        companies[0],
        "Robin Sample",
        "Owner",
        "robin@amberwick-outfitters.example",
        "express_consent",
        "Ticked the newsletter box on 2025-11-02",
        "2025-12-01T15:00:00Z",
        true,
      ],
      // Only a published address, which is not permission.
      [
        companies[1],
        "Alex Placeholder",
        "Marketing Manager",
        "alex@birchwick-outfitters.example",
        "published_address_unverified",
        null,
        null,
        false,
      ],
    ];
    for (const contact of contacts)
      await db.query(
        `INSERT INTO contacts (organization_id, company_id, name, title, email, casl_basis,
           casl_evidence_note, unsubscribed_at, suppressed, source, collected_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'Made up for testing', '2025-11-02T12:00:00Z')
         ON CONFLICT DO NOTHING`,
        [organization, ...contact],
      );
    await db.query(
      `INSERT INTO email_suppressions (organization_id, email, reason, evidence)
       VALUES ($1, 'robin@amberwick-outfitters.example', 'unsubscribed', 'Made up for testing')
       ON CONFLICT DO NOTHING`,
      [organization],
    );

    // The day's list is full, and two of its companies are in the other list too.
    const daily = await list(db, organization, SAMPLE.day, SAMPLE.day);
    const custom = await list(db, organization, SAMPLE.customList, null);
    await fill(db, organization, daily, companies.slice(0, LIST_LIMIT));
    await fill(db, organization, custom, companies.slice(0, 2));
  });
}

/** Finds or makes an organization, its user, and the membership. */
export async function ensureOrganization(
  db: Db,
  name: string,
  email: string,
  userName: string,
): Promise<string> {
  await db.query(
    "INSERT INTO organizations (name) VALUES ($1) ON CONFLICT DO NOTHING",
    [name],
  );
  await db.query(
    "INSERT INTO users (email, name) VALUES ($1, $2) ON CONFLICT DO NOTHING",
    [email.toLowerCase(), userName],
  );
  const { rows } = await db.query<{ id: string }>(
    `WITH found AS (SELECT o.id AS organization_id, u.id AS user_id
       FROM organizations o, users u WHERE o.name = $1 AND u.email = $2),
     joined AS (INSERT INTO organization_members (organization_id, user_id, role)
       SELECT organization_id, user_id, 'owner' FROM found ON CONFLICT DO NOTHING)
     SELECT organization_id AS id FROM found`,
    [name, email.toLowerCase()],
  );
  return rows[0].id;
}

async function company(
  db: Db,
  organization: string,
  index: number,
  name: string,
): Promise<string> {
  const site = `${name.toLowerCase().replaceAll(" ", "-")}.example`;
  const known = await db.query<{ company_id: string }>(
    `SELECT company_id FROM company_identifiers
     WHERE organization_id = $1 AND source = 'website' AND external_id = $2`,
    [organization, site],
  );
  if (known.rows[0]) return known.rows[0].company_id;
  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO companies (organization_id, name, segment, website, phone, city, province)
     VALUES ($1, $2, 'store', $3, $4, 'Halifax', 'NS') RETURNING id`,
    [
      organization,
      name,
      `https://${site}`,
      `902-555-01${String(index % 100).padStart(2, "0")}`,
    ],
  );
  const { id } = rows[0];
  await db.query(
    "INSERT INTO company_identifiers VALUES ($1, 'website', $2, $3)",
    [organization, site, id],
  );
  await db.query(
    `INSERT INTO activities (organization_id, company_id, type, summary)
     VALUES ($1, $2, 'change', 'Sample company added')`,
    [organization, id],
  );
  return id;
}

async function list(
  db: Db,
  organization: string,
  name: string,
  day: string | null,
): Promise<string> {
  await db.query(
    `INSERT INTO prospect_lists (organization_id, name, type, list_date, max_companies, max_top)
     VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING`,
    [
      organization,
      name,
      day ? "daily" : "custom",
      day,
      day ? LIST_LIMIT : null,
      TOP_LIMIT,
    ],
  );
  const { rows } = await db.query<{ id: string }>(
    "SELECT id FROM prospect_lists WHERE organization_id = $1 AND name = $2",
    [organization, name],
  );
  return rows[0].id;
}

/** Only an empty list, so that what somebody removed stays removed. */
async function fill(
  db: Db,
  organization: string,
  listId: string,
  companies: string[],
): Promise<void> {
  const { rowCount } = await db.query(
    "SELECT 1 FROM prospect_list_entries WHERE prospect_list_id = $1 LIMIT 1",
    [listId],
  );
  if (rowCount) return;
  for (const id of companies)
    await db.query(
      `INSERT INTO prospect_list_entries (organization_id, prospect_list_id, company_id)
       VALUES ($1, $2, $3)`,
      [organization, listId, id],
    );
}

if (import.meta.main) {
  const pool = connect();
  try {
    await seed(pool);
    console.log("Sample organization is ready");
  } finally {
    await pool.end();
  }
}
