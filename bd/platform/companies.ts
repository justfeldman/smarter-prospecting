import { siteOf } from "../src/lib/sites.ts";
import { assignments, record } from "./activities.ts";
import { listContacts } from "./contacts.ts";
import { type Database, type Db, transaction } from "./db.ts";
import { ApiError, notFound } from "./errors.ts";
import {
  CLOSING,
  type Company,
  type CompanyCreate,
  type CompanyDetail,
  type CompanyPage,
  type CompanyQuery,
  type CompanyUpdate,
  type RelationshipInput,
} from "./schemas.ts";
import type { Session } from "./session.ts";

/** API field to column. */
const COLUMNS = {
  name: "name",
  country: "country",
  segment: "segment",
  activity: "activity",
  locations: "locations",
  phone: "phone",
  website: "website",
  email: "email",
  address: "address",
  city: "city",
  province: "province",
  latitude: "latitude",
  longitude: "longitude",
};

export const COMPANY = `c.id, c.name, c.country, c.segment, c.activity, c.locations, c.phone, c.website,
  c.email, c.address, c.city, c.province, c.latitude, c.longitude,
  c.created_at AS "createdAt", c.updated_at AS "updatedAt", c.deleted_at AS "deletedAt"`;

export async function listCompanies(
  db: Db,
  { organizationId }: Session,
  query: CompanyQuery,
): Promise<CompanyPage> {
  const search = query.search?.replace(/[\\%_]/g, "\\$&");
  const where = `c.organization_id = $1 AND c.deleted_at IS NULL
    AND ($2::text IS NULL OR c.name ILIKE '%' || $2 || '%' OR c.city ILIKE $2 || '%')
    AND ($3::text IS NULL OR c.segment = $3)
    AND ($4::text IS NULL OR c.province = $4)
    AND ($7::text IS NULL OR c.country = $7)
    AND (($5::text IS NULL AND $6::text IS NULL) OR EXISTS (
      SELECT 1 FROM company_relationships r
      WHERE r.company_id = c.id AND r.organization_id = $1 AND r.ended_on IS NULL
        AND ($5::text IS NULL OR r.kind = $5) AND ($6::text IS NULL OR r.status = $6)))`;
  const values = [
    organizationId,
    search || null,
    query.segment ?? null,
    query.province ?? null,
    query.relationship ?? null,
    query.status ?? null,
    query.country ?? null,
  ];
  const { rows } = await db.query<Company>(
    `SELECT ${COMPANY} FROM companies c WHERE ${where}
     ORDER BY lower(c.name), c.id LIMIT $8 OFFSET $9`,
    [...values, query.limit, query.offset],
  );
  const total = await db.query<{ count: number }>(
    `SELECT count(*)::int AS count FROM companies c WHERE ${where}`,
    values,
  );
  return {
    items: rows,
    total: total.rows[0].count,
    limit: query.limit,
    offset: query.offset,
  };
}

export async function getCompany(
  db: Db,
  session: Session,
  id: string,
): Promise<CompanyDetail> {
  const key = [session.organizationId, id];
  const { rows } = await db.query<Company>(
    `SELECT ${COMPANY} FROM companies c WHERE c.organization_id = $1 AND c.id = $2`,
    key,
  );
  if (!rows[0]) throw notFound("company");
  const relationships = await db.query<CompanyDetail["relationships"][number]>(
    `SELECT id, kind, status, next_step_on AS "nextStepOn", started_on AS "startedOn",
       ended_on AS "endedOn"
     FROM company_relationships WHERE organization_id = $1 AND company_id = $2
     ORDER BY created_at, id`,
    key,
  );
  const lists = await db.query<CompanyDetail["lists"][number]>(
    `SELECT l.id, l.name, e.is_top_10_selected AS "isTop10Selected"
     FROM prospect_list_entries e JOIN prospect_lists l ON l.id = e.prospect_list_id
     WHERE e.organization_id = $1 AND e.company_id = $2 AND e.deleted_at IS NULL
     ORDER BY l.created_at DESC, l.id`,
    key,
  );
  return {
    ...rows[0],
    relationships: relationships.rows,
    contacts: await listContacts(db, session, id),
    lists: lists.rows,
  };
}

export function createCompany(
  pool: Database,
  session: Session,
  input: CompanyCreate,
): Promise<CompanyDetail> {
  return transaction(pool, async (db) => {
    const { fields, values } = assignments(input, COLUMNS, 2);
    const { rows } = await db.query<{ id: string }>(
      `INSERT INTO companies (organization_id, ${fields.map((f) => COLUMNS[f as keyof typeof COLUMNS]).join(", ")})
       VALUES ($1, ${fields.map((_, i) => `$${i + 2}`).join(", ")}) RETURNING id`,
      [session.organizationId, ...values],
    );
    const { id } = rows[0];
    await claimWebsite(db, session, id, input.website);
    await record(db, session, id, "change", "Company added");
    if (input.relationship)
      await setRelationship(db, session, id, input.relationship);
    return getCompany(db, session, id);
  });
}

export function updateCompany(
  pool: Database,
  session: Session,
  id: string,
  input: CompanyUpdate,
): Promise<CompanyDetail> {
  return transaction(pool, async (db) => {
    const { sql, values, fields } = assignments(input, COLUMNS, 3);
    if (input.deleted !== undefined) {
      sql.push(
        `deleted_at = ${input.deleted ? "coalesce(deleted_at, now())" : "NULL"}`,
      );
      fields.push(input.deleted ? "removed" : "restored");
    }
    const key = [session.organizationId, id];
    // Locked, so that two changes at once cannot open two relationships.
    const found = await db.query(
      "SELECT 1 FROM companies WHERE organization_id = $1 AND id = $2 FOR UPDATE",
      key,
    );
    if (!found.rowCount) throw notFound("company");
    if (sql.length) {
      await db.query(
        `UPDATE companies SET ${sql.join(", ")} WHERE organization_id = $1 AND id = $2`,
        [...key, ...values],
      );
      if (input.website) await claimWebsite(db, session, id, input.website);
      await record(db, session, id, "change", `Changed: ${fields.join(", ")}`, {
        details: { fields },
      });
    }
    if (input.relationship)
      await setRelationship(db, session, id, input.relationship);
    return getCompany(db, session, id);
  });
}

/** One website, one company. Shared sites such as Facebook identify nobody. */
async function claimWebsite(
  db: Db,
  { organizationId }: Session,
  companyId: string,
  website: string | null,
) {
  const site = siteOf(website);
  if (!site) return;
  await db.query(
    `INSERT INTO company_identifiers (organization_id, source, external_id, company_id)
     VALUES ($1, 'website', $2, $3) ON CONFLICT DO NOTHING`,
    [organizationId, site, companyId],
  );
  const { rows } = await db.query<{ company_id: string }>(
    `SELECT company_id FROM company_identifiers
     WHERE organization_id = $1 AND source = 'website' AND external_id = $2`,
    [organizationId, site],
  );
  if (rows[0].company_id !== companyId)
    throw new ApiError(
      409,
      "company_exists",
      "Another company already has this website",
      { companyId: rows[0].company_id },
    );
}

/** Opens a relationship or moves the open one. Lock the company first. */
export async function setRelationship(
  db: Db,
  session: Session,
  companyId: string,
  { kind, status, nextStepOn }: RelationshipInput,
) {
  const closes = CLOSING.includes(status);
  const key = [session.organizationId, companyId, kind];
  const before = await db.query<{ status: string }>(
    `SELECT status FROM company_relationships
     WHERE organization_id = $1 AND company_id = $2 AND kind = $3 AND ended_on IS NULL`,
    key,
  );
  await db.query(
    before.rows[0]
      ? `UPDATE company_relationships SET status = $4,
           next_step_on = CASE WHEN $6 THEN $5::date ELSE next_step_on END,
           ended_on = CASE WHEN $7 THEN current_date END
         WHERE organization_id = $1 AND company_id = $2 AND kind = $3 AND ended_on IS NULL`
      : `INSERT INTO company_relationships
           (organization_id, company_id, kind, status, next_step_on, ended_on, owner_id)
         VALUES ($1, $2, $3, $4, CASE WHEN $6 THEN $5::date END,
           CASE WHEN $7 THEN current_date END,
           (SELECT owner_id FROM company_relationships
            WHERE organization_id = $1 AND company_id = $2 ORDER BY created_at DESC LIMIT 1))`,
    [...key, status, nextStepOn ?? null, nextStepOn !== undefined, closes],
  );
  const from = before.rows[0]?.status;
  if (from !== status)
    await record(
      db,
      session,
      companyId,
      "status_change",
      from ? `${kind}: ${from} to ${status}` : `${kind}: ${status}`,
      { details: { kind, from: from ?? null, to: status } },
    );
}
