import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Listing } from "./directory.ts";
import {
  type Company,
  type CompanyRecord,
  type Contact,
  DAILY_TARGET,
  type Findings,
  type RecordSummary,
  type Research,
  type SavedList,
} from "./model.ts";
import { seniority } from "./seniority.ts";
import { industryOf, sizeOf } from "../lib/industries.ts";

/** Add new steps at the end. Never change one that has been released. */
const MIGRATIONS = [
  // 1: companies and lists. The first release had no version number, hence IF NOT EXISTS.
  `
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
  `,
  // 2: research, contacts and notes.
  `
      CREATE TABLE research (
        company_id TEXT PRIMARY KEY REFERENCES companies,
        status TEXT NOT NULL CHECK (status IN ('queued', 'done', 'unavailable')),
        finished_at TEXT, reason TEXT,
        -- Findings as JSON, without people.
        findings TEXT
      ) STRICT;
      CREATE TABLE contacts (
        id INTEGER PRIMARY KEY, company_id TEXT NOT NULL REFERENCES companies,
        name TEXT NOT NULL COLLATE NOCASE, title TEXT, email TEXT, phone TEXT,
        source_url TEXT, is_edited INTEGER NOT NULL,
        -- Kept when removed, so that research does not bring the person back.
        is_removed INTEGER NOT NULL DEFAULT 0,
        UNIQUE (company_id, name)
      ) STRICT;
      CREATE TABLE notes (company_id TEXT PRIMARY KEY REFERENCES companies, text TEXT NOT NULL) STRICT;
  `,
];

/** Everything the app remembers, in one file on this computer. */
export class Store {
  private readonly db: DatabaseSync;

  constructor(path: string) {
    this.db = new DatabaseSync(path);
    this.db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
    this.migrate();
  }

  /** Brings a file from any earlier version up to date. */
  private migrate(): void {
    const version = this.db.prepare("PRAGMA user_version").get()!
      .user_version as number;
    if (version > MIGRATIONS.length)
      throw new Error("This data was saved by a newer version of the app");
    for (const [index, sql] of MIGRATIONS.entries()) {
      if (index < version) continue;
      this.transaction(() =>
        this.db.exec(`${sql}; PRAGMA user_version = ${index + 1}`),
      );
    }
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

  record(id: string): CompanyRecord | null {
    const company = this.company(id);
    if (!company) return null;
    const row = this.db
      .prepare("SELECT * FROM research WHERE company_id = ?")
      .get(id);
    const notes = this.db
      .prepare("SELECT text FROM notes WHERE company_id = ?")
      .get(id);
    return {
      company,
      research: row ? toResearch(row) : null,
      contacts: this.contacts(id),
      notes: (notes?.text as string) ?? "",
      lists: this.lists(),
      memberOf: this.memberships()[id] ?? [],
    };
  }

  /** People at one company or at all of them, most senior first. */
  contacts(companyId?: string): Contact[] {
    return this.db
      .prepare(
        `SELECT * FROM contacts WHERE is_removed = 0 AND company_id = coalesce(?, company_id)
         ORDER BY id`,
      )
      .all(companyId ?? null)
      .map(toContact)
      .sort((a, b) => seniority(a.title) - seniority(b.title));
  }

  /** For companies that have been researched or have a contact. */
  summaries(): Record<string, RecordSummary> {
    const result: Record<string, RecordSummary> = {};
    const of = (id: string) =>
      (result[id] ??= { status: null, lead: null, signals: [] });
    for (const row of this.db.prepare("SELECT * FROM research").all()) {
      const research = toResearch(row);
      const summary = of(row.company_id as string);
      summary.status = research.status;
      if (research.status === "done")
        summary.signals = research.findings.signals.map((s) => s.label);
    }
    for (const contact of this.contacts())
      of(contact.companyId).lead ??= contact;
    return result;
  }

  /** Puts companies in the queue. Returns how many joined it. */
  queueResearch(ids: readonly string[], again = false): number {
    const insert = this.db.prepare(`
      INSERT INTO research (company_id, status) SELECT id, 'queued' FROM companies WHERE id = ?
      ON CONFLICT (company_id) DO UPDATE SET status = 'queued' WHERE ${again ? "status <> 'queued'" : "FALSE"}`);
    let queued = 0;
    this.transaction(() => {
      for (const id of ids) queued += Number(insert.run(id).changes);
    });
    return queued;
  }

  queuedForResearch(): Company[] {
    return this.db
      .prepare(
        `SELECT c.* FROM research r JOIN companies c ON c.id = r.company_id
         WHERE r.status = 'queued' ORDER BY r.rowid`,
      )
      .all()
      .map(toCompany);
  }

  saveFindings(
    companyId: string,
    { people, ...rest }: Findings,
    now: Date,
  ): void {
    const insert = this.db.prepare(`
      INSERT INTO contacts (company_id, name, title, email, source_url, is_edited)
      VALUES (?, ?, ?, ?, ?, 0)
      ON CONFLICT (company_id, name) DO UPDATE SET
        title = excluded.title, email = excluded.email, source_url = excluded.source_url
      WHERE is_edited = 0`);
    this.transaction(() => {
      this.db
        .prepare(
          `UPDATE research SET status = 'done', finished_at = ?, reason = NULL, findings = ?
           WHERE company_id = ?`,
        )
        .run(now.toISOString(), JSON.stringify(rest), companyId);
      // People the site no longer names have probably left.
      this.db
        .prepare(
          "DELETE FROM contacts WHERE company_id = ? AND is_edited = 0 AND is_removed = 0",
        )
        .run(companyId);
      for (const p of people)
        insert.run(companyId, p.name, p.title, p.email, p.url);
    });
  }

  /** Earlier contacts stay: failing to read a site says nothing about them. */
  saveUnavailable(companyId: string, reason: string, now: Date): void {
    this.db
      .prepare(
        `UPDATE research SET status = 'unavailable', finished_at = ?, reason = ?, findings = NULL
         WHERE company_id = ?`,
      )
      .run(now.toISOString(), reason, companyId);
  }

  /** Adds a person, or corrects the one with this name. */
  saveContact(
    companyId: string,
    contact: Pick<Contact, "name" | "title" | "email" | "phone">,
  ): void {
    this.db
      .prepare(
        `
        INSERT INTO contacts (company_id, name, title, email, phone, is_edited)
        VALUES (?, ?, ?, ?, ?, 1)
        ON CONFLICT (company_id, name) DO UPDATE SET
          title = excluded.title, email = excluded.email, phone = excluded.phone,
          is_edited = 1, is_removed = 0`,
      )
      .run(
        companyId,
        contact.name,
        contact.title,
        contact.email,
        contact.phone,
      );
  }

  removeContact(id: number): void {
    this.db.prepare("UPDATE contacts SET is_removed = 1 WHERE id = ?").run(id);
  }

  saveNotes(companyId: string, text: string): void {
    this.db
      .prepare(
        "INSERT INTO notes VALUES (?, ?) ON CONFLICT DO UPDATE SET text = excluded.text",
      )
      .run(companyId, text);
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

function toContact(row: Record<string, unknown>): Contact {
  const { id, name, title, email, phone } = row as Contact;
  return {
    id,
    companyId: row.company_id as string,
    name,
    title,
    email,
    phone,
    sourceUrl: row.source_url as string | null,
    isEdited: !!row.is_edited,
  };
}

function toResearch(row: Record<string, unknown>): Research {
  const at = row.finished_at as string;
  switch (row.status) {
    case "done":
      return {
        status: "done",
        at,
        findings: JSON.parse(row.findings as string),
      };
    case "unavailable":
      return { status: "unavailable", at, reason: row.reason as string };
    default:
      return { status: "queued" };
  }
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
