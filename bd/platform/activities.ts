import type { OutreachKind } from "../src/data/model.ts";
import type { Db } from "./db.ts";
import type { Session } from "./session.ts";

/** Adds one line to a company's timeline. */
export async function record(
  db: Db,
  session: Session,
  companyId: string,
  type: "change" | "status_change" | "note" | "research_run" | OutreachKind,
  summary: string,
  extra: { contactId?: string; details?: Record<string, unknown> } = {},
): Promise<void> {
  await db.query(
    `INSERT INTO activities
       (organization_id, company_id, contact_id, user_id, type, summary, details)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      session.organizationId,
      companyId,
      extra.contactId ?? null,
      session.userId,
      type,
      summary,
      extra.details ?? {},
    ],
  );
}

/** "name = $3, phone = $4" for the fields that were sent. Column names come from our own code. */
export function assignments(
  input: Record<string, unknown>,
  columns: Record<string, string>,
  first: number,
): { sql: string[]; values: unknown[]; fields: string[] } {
  const fields = Object.keys(columns).filter((key) => input[key] !== undefined);
  return {
    sql: fields.map((key, index) => `${columns[key]} = $${first + index}`),
    values: fields.map((key) => input[key]),
    fields,
  };
}
