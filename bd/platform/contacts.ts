import type pg from "pg";
import { assignments, record } from "./activities.ts";
import { type Db, transaction } from "./db.ts";
import { ApiError, notFound } from "./errors.ts";
import type { Contact, ContactCreate, ContactUpdate } from "./schemas.ts";
import type { Session } from "./session.ts";

const COLUMNS = {
  name: "name",
  title: "title",
  email: "email",
  phone: "phone",
  source: "source",
  collectedAt: "collected_at",
  caslBasis: "casl_basis",
  caslEvidenceNote: "casl_evidence_note",
  caslEvidenceUrl: "casl_evidence_url",
  unsubscribedAt: "unsubscribed_at",
  suppressed: "suppressed",
};

// An address on the do-not-email list counts for everyone who has it.
const CONTACT = `p.id, p.company_id AS "companyId", p.name, p.title, p.email, p.phone, p.source,
  p.collected_at AS "collectedAt", p.casl_basis AS "caslBasis",
  p.casl_evidence_note AS "caslEvidenceNote", p.casl_evidence_url AS "caslEvidenceUrl",
  p.unsubscribed_at AS "unsubscribedAt",
  p.suppressed OR EXISTS (SELECT 1 FROM email_suppressions s
    WHERE s.organization_id = p.organization_id AND s.email = p.email) AS suppressed,
  p.created_at AS "createdAt", p.updated_at AS "updatedAt", p.deleted_at AS "deletedAt"`;

/** People at one company. The ones that were removed are left out. */
export async function listContacts(
  db: Db,
  { organizationId }: Session,
  companyId: string,
): Promise<Contact[]> {
  const found = await db.query(
    "SELECT 1 FROM companies WHERE organization_id = $1 AND id = $2",
    [organizationId, companyId],
  );
  if (!found.rowCount) throw notFound("company");
  const { rows } = await db.query<Contact>(
    `SELECT ${CONTACT} FROM contacts p
     WHERE p.organization_id = $1 AND p.company_id = $2 AND p.deleted_at IS NULL
     ORDER BY p.created_at, p.id`,
    [organizationId, companyId],
  );
  return rows;
}

async function getContact(db: Db, session: Session, id: string) {
  const { rows } = await db.query<Contact>(
    `SELECT ${CONTACT} FROM contacts p WHERE p.organization_id = $1 AND p.id = $2`,
    [session.organizationId, id],
  );
  if (!rows[0]) throw notFound("contact");
  return rows[0];
}

export function createContact(
  pool: pg.Pool,
  session: Session,
  companyId: string,
  input: ContactCreate,
): Promise<Contact> {
  return refusals(() =>
    transaction(pool, async (db) => {
      const company = await db.query(
        `SELECT 1 FROM companies
         WHERE organization_id = $1 AND id = $2 AND deleted_at IS NULL`,
        [session.organizationId, companyId],
      );
      if (!company.rowCount) throw notFound("company");
      const { fields, values } = assignments(input, COLUMNS, 3);
      const { rows } = await db.query<{ id: string }>(
        `INSERT INTO contacts (organization_id, company_id, is_edited,
           ${fields.map((f) => COLUMNS[f as keyof typeof COLUMNS]).join(", ")})
         VALUES ($1, $2, true, ${fields.map((_, i) => `$${i + 3}`).join(", ")}) RETURNING id`,
        [session.organizationId, companyId, ...values],
      );
      const { id } = rows[0];
      await suppressAddress(db, session, id);
      await record(db, session, companyId, "change", "Contact added", {
        contactId: id,
      });
      return getContact(db, session, id);
    }),
  );
}

export function updateContact(
  pool: pg.Pool,
  session: Session,
  id: string,
  input: ContactUpdate,
): Promise<Contact> {
  return refusals(() =>
    transaction(pool, async (db) => {
      const before = await getContact(db, session, id);
      const { sql, values, fields } = assignments(input, COLUMNS, 3);
      if (input.deleted !== undefined) {
        sql.push(
          `deleted_at = ${input.deleted ? "coalesce(deleted_at, now())" : "NULL"}`,
        );
        fields.push(input.deleted ? "removed" : "restored");
      }
      if (!sql.length) return before;
      await db.query(
        `UPDATE contacts SET is_edited = true, ${sql.join(", ")}
         WHERE organization_id = $1 AND id = $2`,
        [session.organizationId, id, ...values],
      );
      await suppressAddress(db, session, id);
      await record(
        db,
        session,
        before.companyId,
        "change",
        `Contact changed: ${fields.join(", ")}`,
        { contactId: id, details: { fields } },
      );
      return getContact(db, session, id);
    }),
  );
}

/** Puts the address of somebody who said no on the do-not-email list. It never takes one off. */
async function suppressAddress(db: Db, session: Session, contactId: string) {
  await db.query(
    `INSERT INTO email_suppressions (organization_id, email, reason, evidence)
     SELECT organization_id, email,
       CASE WHEN unsubscribed_at IS NULL THEN 'manual' ELSE 'unsubscribed' END,
       'Recorded on a contact'
     FROM contacts
     WHERE organization_id = $1 AND id = $2 AND email IS NOT NULL
       AND (suppressed OR unsubscribed_at IS NOT NULL)
     ON CONFLICT DO NOTHING`,
    [session.organizationId, contactId],
  );
}

/** Turns what the database refuses into an answer the caller can use. */
async function refusals<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    switch ((error as { constraint?: string }).constraint) {
      case "one_contact_per_name":
        throw new ApiError(
          409,
          "contact_exists",
          "This company already has a contact with this name, perhaps a removed one",
        );
      case "basis_needs_evidence":
        throw new ApiError(
          422,
          "evidence_missing",
          "This basis needs a note or an address that proves it",
        );
      default:
        throw error;
    }
  }
}
