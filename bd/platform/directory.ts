/** The public directory, and how a business in it becomes a company of ours. */
import type { Listing } from "../src/data/directory.ts";
import { siteOf } from "../src/lib/sites.ts";
import type { Db } from "./db.ts";

/** The source of the identifier that joins a company to its place on the map. */
export const LISTING = "prospect-map";

export const isUuid = (value: string) =>
  /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);

/** Runs a statement over rows, which it sees as `rows` with the columns given, and `n`. */
export const each = (
  db: Db,
  columns: string,
  rows: readonly unknown[],
  sql: string,
  values: unknown[] = [],
) =>
  db.query(
    sql.replace(
      "$rows",
      `ROWS FROM (jsonb_to_recordset($1::jsonb) AS (${columns})) WITH ORDINALITY AS rows (${columns
        .split(",")
        .map((column) => column.trim().split(" ")[0])
        .join(", ")}, n)`,
    ),
    [JSON.stringify(rows), ...values],
  );

/** What a listing and a company share, and may be refreshed by the directory. */
const FACTS = [
  "name",
  "country",
  "segment",
  "activity",
  "locations",
  "phone",
  "website",
  "email",
  "address",
  "city",
  "province",
  "latitude",
  "longitude",
];

/** A company without an address has none; a listing has an empty one. */
const value = (table: string, fact: string) =>
  fact === "address" ? `nullif(${table}.address, '')` : `${table}.${fact}`;

/** Saves a reading of the directory. `onlyNew` leaves the listings that are there as they are. */
export async function saveListings(
  db: Db,
  listings: readonly (Listing & { seenAt: string })[],
  onlyNew = false,
): Promise<void> {
  // In parts, because one message can only be so long.
  for (let start = 0; start < listings.length; start += 5000) {
    const rows = listings
      .slice(start, start + 5000)
      .map(({ lat, lng, seenAt, ...listing }) => ({
        ...listing,
        seen_at: seenAt,
        site: siteOf(listing.website),
        latitude: lat,
        longitude: lng,
      }));
    const columns = `id text, site text, name text, country text, segment text, activity text,
      locations integer, phone text, website text, email text, address text, city text,
      province text, latitude float8, longitude float8,
      seen_at timestamptz`;
    // A company follows the directory, except where somebody changed it.
    if (!onlyNew)
      await each(
        db,
        columns,
        rows,
        `UPDATE companies c SET ${FACTS.map(
          (f) =>
            `${f} = CASE WHEN c.${f} IS NOT DISTINCT FROM ${value("old", f)}
              THEN ${value("rows", f)} ELSE c.${f} END`,
        ).join(", ")}
         FROM $rows JOIN directory_listings old ON old.id = rows.id
         JOIN company_identifiers i ON i.source = '${LISTING}' AND i.external_id = rows.id
         WHERE c.id = i.company_id AND c.organization_id = i.organization_id
           AND (${FACTS.map((f) => `old.${f}`).join(", ")})
             IS DISTINCT FROM (${FACTS.map((f) => `rows.${f}`).join(", ")})`,
      );
    await each(
      db,
      columns,
      rows,
      `INSERT INTO directory_listings (id, site, ${FACTS.join(", ")}, seen_at)
       SELECT id, site, ${FACTS.join(", ")}, seen_at FROM $rows
       ON CONFLICT (id) DO ${
         onlyNew
           ? "NOTHING"
           : `UPDATE SET site = excluded.site, seen_at = excluded.seen_at, ${FACTS.map((f) => `${f} = excluded.${f}`).join(", ")}`
       }`,
    );
  }
}

/**
 * Makes companies of the listings that are not yet, and returns how many. A company that is known
 * by the same website in the same country is joined to its listing instead.
 */
export async function ensureCompanies(
  db: Db,
  organizationId: string,
  listingIds: readonly string[],
  summary: string,
  userId: string | null = null,
): Promise<number> {
  // A company that somebody typed in has no listing. The app knows it by our own id.
  const own = listingIds.filter(isUuid);
  if (own.length)
    await db.query(
      `INSERT INTO company_identifiers (organization_id, source, external_id, company_id)
       SELECT $1, '${LISTING}', c.id::text, c.id FROM companies c
       WHERE c.organization_id = $1 AND c.id = ANY($2::uuid[]) AND NOT EXISTS (
         SELECT 1 FROM company_identifiers i WHERE i.company_id = c.id AND i.source = '${LISTING}')
       ON CONFLICT DO NOTHING`,
      [organizationId, own],
    );
  const values = [organizationId, listingIds];
  const missing = `l.id = ANY($2::text[]) AND NOT EXISTS (SELECT 1 FROM company_identifiers i
    WHERE i.organization_id = $1 AND i.source = '${LISTING}' AND i.external_id = l.id)`;
  const any = await db.query(
    `SELECT 1 FROM directory_listings l WHERE ${missing} LIMIT 1`,
    values,
  );
  if (!any.rowCount) return 0;
  // One at a time, so that two readers cannot both add the same business.
  await db.query(
    "SELECT 1 FROM organizations WHERE id = $1 FOR NO KEY UPDATE",
    [organizationId],
  );
  await db.query(
    `INSERT INTO company_identifiers (organization_id, source, external_id, company_id)
     SELECT $1, '${LISTING}', l.id, w.company_id FROM directory_listings l
     JOIN company_identifiers w ON w.organization_id = $1 AND w.source = 'website'
       AND w.external_id = l.site
     JOIN companies c ON c.id = w.company_id AND c.country = l.country
     WHERE ${missing}`,
    values,
  );
  const { rowCount } = await db.query(
    `WITH new AS MATERIALIZED (
       SELECT l.*, gen_random_uuid() AS company_id FROM directory_listings l WHERE ${missing}),
     added AS (
       INSERT INTO companies (id, organization_id, ${FACTS.join(", ")})
       SELECT company_id, $1, ${FACTS.map((f) => value("new", f)).join(", ")}
       FROM new),
     named AS (
       INSERT INTO company_identifiers (organization_id, source, external_id, company_id)
       SELECT $1, v.source, v.value, new.company_id FROM new
       CROSS JOIN LATERAL (VALUES ('${LISTING}', new.id), ('website', new.site)) v (source, value)
       WHERE v.value IS NOT NULL
       -- One website can serve two countries. The company that had it first keeps it.
       ON CONFLICT DO NOTHING)
     INSERT INTO activities (organization_id, company_id, user_id, type, summary)
     SELECT $1, company_id, $4, 'change', $3 FROM new`,
    [...values, summary, userId],
  );
  return rowCount;
}
