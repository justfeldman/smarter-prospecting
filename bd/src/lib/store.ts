import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Company } from "./company.ts";
import type { Listing } from "./directory.ts";
import { industryOf, sizeOf } from "./industries.ts";

export type SavedList = {
  id: number;
  /** For a daily list, the date it was made for. */
  name: string;
  isDaily: boolean;
  count: number;
};

/** How many prospects a day's outbound list holds. */
export const DAILY_TARGET = 100;

/** Everything the app remembers, in one file on this computer. */
export class Store {
  private readonly db: DatabaseSync;

  constructor(path: string) {
    this.db = new DatabaseSync(path);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA foreign_keys = ON;
      CREATE TABLE IF NOT EXISTS companies (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, naics INTEGER, activity TEXT, staff TEXT,
        phone TEXT, website TEXT, email TEXT, address TEXT NOT NULL, area TEXT,
        lng REAL NOT NULL, lat REAL NOT NULL,
        -- When the directory last contained it. Saved companies are kept after they leave it.
        seen_at TEXT NOT NULL
      ) STRICT;
      CREATE TABLE IF NOT EXISTS lists (
        id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE,
        is_daily INTEGER NOT NULL, created_at TEXT NOT NULL
      ) STRICT;
      CREATE TABLE IF NOT EXISTS list_companies (
        list_id INTEGER NOT NULL REFERENCES lists ON DELETE CASCADE,
        company_id TEXT NOT NULL REFERENCES companies,
        PRIMARY KEY (list_id, company_id)
      ) STRICT;
    `);
  }

  /** When the directory was last read, or null before the first time. */
  readAt(): string | null {
    const row = this.db
      .prepare("SELECT max(seen_at) AS at FROM companies")
      .get();
    return (row?.at as string | null) ?? null;
  }

  replaceDirectory(listings: readonly Listing[], now: Date): void {
    const at = now.toISOString();
    const insert = this.db.prepare(`
      INSERT INTO companies VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (id) DO UPDATE SET
        name = excluded.name, naics = excluded.naics, activity = excluded.activity,
        staff = excluded.staff, phone = excluded.phone, website = excluded.website,
        email = excluded.email, address = excluded.address, area = excluded.area,
        lng = excluded.lng, lat = excluded.lat, seen_at = excluded.seen_at`);
    this.transaction(() => {
      for (const c of listings) {
        insert.run(
          c.id,
          c.name,
          c.naics,
          c.activity,
          c.staff,
          c.phone,
          c.website,
          c.email,
          c.address,
          c.area,
          c.lng,
          c.lat,
          at,
        );
      }
    });
  }

  /** Companies in the latest reading of the directory. */
  companies(): Company[] {
    return this.db
      .prepare(
        "SELECT * FROM companies WHERE seen_at = (SELECT max(seen_at) FROM companies)",
      )
      .all()
      .map(toCompany);
  }

  lists(): SavedList[] {
    return this.db
      .prepare(
        `
        SELECT l.id, l.name, l.is_daily AS isDaily, count(c.company_id) AS count
        FROM lists l LEFT JOIN list_companies c ON c.list_id = l.id
        GROUP BY l.id ORDER BY l.id DESC`,
      )
      .all()
      .map((row) => ({ ...row, isDaily: !!row.isDaily }) as SavedList);
  }

  list(id: number): { list: SavedList; companies: Company[] } | null {
    const list = this.lists().find((item) => item.id === id);
    if (!list) return null;
    const companies = this.db
      .prepare(
        `
        SELECT c.* FROM list_companies l JOIN companies c ON c.id = l.company_id
        WHERE l.list_id = ? ORDER BY l.rowid`,
      )
      .all(id)
      .map(toCompany);
    return { list, companies };
  }

  /** The lists each saved company is in. */
  memberships(): Record<string, number[]> {
    const result: Record<string, number[]> = {};
    for (const row of this.db.prepare("SELECT * FROM list_companies").all()) {
      (result[row.company_id as string] ??= []).push(row.list_id as number);
    }
    return result;
  }

  /** The shared company record behind the map, the lists and outbound. */
  company(id: string): Company | null {
    const row = this.db.prepare("SELECT * FROM companies WHERE id = ?").get(id);
    return row ? toCompany(row) : null;
  }

  /** Every company in at least one list. */
  savedCompanies(): Company[] {
    return this.db
      .prepare(
        `
        SELECT * FROM companies WHERE id IN (SELECT company_id FROM list_companies)
        ORDER BY name COLLATE NOCASE`,
      )
      .all()
      .map(toCompany);
  }

  /** Finds the list with this name, or makes it. */
  createList(name: string, now: Date, isDaily = false): number {
    this.db
      .prepare(
        `
        INSERT INTO lists (name, is_daily, created_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING`,
      )
      .run(name, Number(isDaily), now.toISOString());
    return this.db.prepare("SELECT id FROM lists WHERE name = ?").get(name)
      ?.id as number;
  }

  /** Returns how many were added. A daily list stops at its target. */
  addToList(listId: number, companyIds: readonly string[]): number {
    const insert = this.db.prepare(`
      INSERT INTO list_companies SELECT l.id, c.id FROM lists l, companies c
      WHERE l.id = ? AND c.id = ? AND (l.is_daily = 0 OR
        (SELECT count(*) FROM list_companies WHERE list_id = l.id) < ${DAILY_TARGET})
      ON CONFLICT DO NOTHING`);
    let added = 0;
    this.transaction(() => {
      for (const id of companyIds)
        added += Number(insert.run(listId, id).changes);
    });
    return added;
  }

  removeFromList(listId: number, companyId: string): void {
    this.db
      .prepare(
        "DELETE FROM list_companies WHERE list_id = ? AND company_id = ?",
      )
      .run(listId, companyId);
  }

  deleteList(id: number): void {
    this.db.prepare("DELETE FROM lists WHERE id = ?").run(id);
  }

  private transaction(work: () => void): void {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      work();
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }
}

function toCompany(row: Record<string, unknown>): Company {
  const { id, name, activity, phone, website, email, address, area, lng, lat } =
    row as Company;
  return {
    id,
    name,
    activity,
    phone,
    website,
    email,
    address,
    area,
    lng,
    lat,
    industry: industryOf(row.naics as number | null),
    size: sizeOf(row.staff as string | null),
  };
}

// Development reloads modules; the open file has to outlive them.
const shared = globalThis as { prospectStore?: Store };

export function store(): Store {
  if (!shared.prospectStore) {
    const path = resolve(
      /* turbopackIgnore: true */ process.env.PROSPECT_DB ??
        "data/prospects.db",
    );
    mkdirSync(dirname(path), { recursive: true });
    shared.prospectStore = new Store(path);
  }
  return shared.prospectStore;
}
