import type pg from "pg";
import { record } from "./activities.ts";
import { COMPANY } from "./companies.ts";
import { type Db, transaction } from "./db.ts";
import { ApiError, notFound } from "./errors.ts";
import {
  type Company,
  type EntryInput,
  type EntryUpdate,
  LIST_LIMIT,
  type ListCreate,
  type ProspectList,
  TOP_LIMIT,
} from "./schemas.ts";
import type { Session } from "./session.ts";

const LIST = `id, name, type, list_date AS "listDate", max_companies AS "maxCompanies",
  max_top AS "maxTop"`;

/** Makes a list. The same day or name gives the list that is there already. */
export async function createList(
  db: Db,
  session: Session,
  input: ListCreate,
): Promise<ProspectList> {
  const daily = input.type === "daily";
  const name = daily ? input.listDate : input.name;
  await db.query(
    `INSERT INTO prospect_lists (organization_id, name, type, list_date, max_companies, max_top)
     VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING`,
    [
      session.organizationId,
      name,
      input.type,
      daily ? input.listDate : null,
      daily ? LIST_LIMIT : null,
      TOP_LIMIT,
    ],
  );
  const { rows } = await db.query<{ id: string }>(
    `SELECT id FROM prospect_lists WHERE organization_id = $1 AND type = $2
       AND (lower(name) = lower($3))`,
    [session.organizationId, input.type, name],
  );
  if (!rows[0])
    throw new ApiError(409, "name_taken", "Another list has this name");
  return getList(db, session, rows[0].id);
}

export async function getDailyList(
  db: Db,
  session: Session,
  date: string,
): Promise<ProspectList> {
  const { rows } = await db.query<{ id: string }>(
    "SELECT id FROM prospect_lists WHERE organization_id = $1 AND list_date = $2",
    [session.organizationId, date],
  );
  if (!rows[0]) throw notFound("list");
  return getList(db, session, rows[0].id);
}

export async function getList(
  db: Db,
  { organizationId }: Session,
  id: string,
): Promise<ProspectList> {
  const list = await db.query<Omit<ProspectList, "entries">>(
    `SELECT ${LIST} FROM prospect_lists WHERE organization_id = $1 AND id = $2`,
    [organizationId, id],
  );
  if (!list.rows[0]) throw notFound("list");
  const { rows } = await db.query<
    Company & { isTop10Selected: boolean; rank: number | null }
  >(
    `SELECT ${COMPANY}, e.is_top_10_selected AS "isTop10Selected", e.rank
     FROM prospect_list_entries e JOIN companies c ON c.id = e.company_id
     WHERE e.organization_id = $1 AND e.prospect_list_id = $2 AND e.deleted_at IS NULL
     ORDER BY e.is_top_10_selected DESC, e.rank NULLS LAST, e.created_at, lower(c.name), c.id`,
    [organizationId, id],
  );
  return {
    ...list.rows[0],
    entries: rows.map(({ isTop10Selected, rank, ...company }) => ({
      company,
      isTop10Selected,
      rank,
    })),
  };
}

export function addEntry(
  pool: pg.Pool,
  session: Session,
  listId: string,
  { companyId, isTop10Selected, rank }: EntryInput,
): Promise<ProspectList> {
  return refusals(() =>
    transaction(pool, async (db) => {
      const list = await nameOf(db, session, listId);
      const company = await db.query(
        `SELECT 1 FROM companies
         WHERE organization_id = $1 AND id = $2 AND deleted_at IS NULL`,
        [session.organizationId, companyId],
      );
      if (!company.rowCount) throw notFound("company");
      const { rowCount } = await db.query(
        `INSERT INTO prospect_list_entries
           (organization_id, prospect_list_id, company_id, is_top_10_selected, rank)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (prospect_list_id, company_id) DO UPDATE SET deleted_at = NULL,
           is_top_10_selected = excluded.is_top_10_selected, rank = excluded.rank
         WHERE prospect_list_entries.deleted_at IS NOT NULL`,
        [
          session.organizationId,
          listId,
          companyId,
          isTop10Selected,
          isTop10Selected ? rank : null,
        ],
      );
      if (!rowCount)
        throw new ApiError(
          409,
          "already_in_list",
          "This company is already in the list",
        );
      await record(db, session, companyId, "change", `Added to list ${list}`, {
        details: { listId },
      });
      return getList(db, session, listId);
    }),
  );
}

export function updateEntry(
  pool: pg.Pool,
  session: Session,
  listId: string,
  companyId: string,
  { isTop10Selected, rank }: EntryUpdate,
): Promise<ProspectList> {
  return change(
    pool,
    session,
    listId,
    companyId,
    "is_top_10_selected = $4, rank = $5",
    [isTop10Selected, isTop10Selected ? rank : null],
    isTop10Selected ? "Chosen for the top 10 of" : "Taken out of the top 10 of",
  );
}

export function removeEntry(
  pool: pg.Pool,
  session: Session,
  listId: string,
  companyId: string,
): Promise<ProspectList> {
  return change(
    pool,
    session,
    listId,
    companyId,
    "deleted_at = now(), is_top_10_selected = false, rank = NULL",
    [],
    "Removed from",
  );
}

function change(
  pool: pg.Pool,
  session: Session,
  listId: string,
  companyId: string,
  set: string,
  values: unknown[],
  what: string,
): Promise<ProspectList> {
  return refusals(() =>
    transaction(pool, async (db) => {
      const list = await nameOf(db, session, listId);
      const { rowCount } = await db.query(
        `UPDATE prospect_list_entries SET ${set}
         WHERE organization_id = $1 AND prospect_list_id = $2 AND company_id = $3
           AND deleted_at IS NULL`,
        [session.organizationId, listId, companyId, ...values],
      );
      if (!rowCount) throw notFound("list entry");
      await record(db, session, companyId, "change", `${what} list ${list}`, {
        details: { listId },
      });
      return getList(db, session, listId);
    }),
  );
}

/** Locks the list, so that its limits are counted one writer at a time. */
async function nameOf(db: Db, session: Session, listId: string) {
  const { rows } = await db.query<{ name: string }>(
    `SELECT name FROM prospect_lists WHERE organization_id = $1 AND id = $2 FOR UPDATE`,
    [session.organizationId, listId],
  );
  if (!rows[0]) throw notFound("list");
  return rows[0].name;
}

async function refusals<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    const { message, detail } = error as { message: string; detail?: string };
    if (message === "list_full")
      throw new ApiError(
        409,
        "list_full",
        `This list is full: it holds ${detail} companies`,
      );
    if (message === "top_full")
      throw new ApiError(
        409,
        "top_full",
        `The top ${detail} of this list are chosen already`,
      );
    throw error;
  }
}
