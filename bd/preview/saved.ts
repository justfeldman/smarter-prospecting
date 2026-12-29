/**
 * Keeps what the user does: one document for each company they touch and one for each list, in the
 * page's own database, private to them. Without that, this browser remembers it.
 */
import { local as store } from "./store";
import { demo } from "./demo-data";
import type { Sender } from "@/data/model";
import type { DatabaseSync } from "node:sqlite";

type Json = Record<string, unknown>;
type Doc = { id: string; exists: boolean; data(): Json | undefined };
type Collection = {
  get(): Promise<{ docs: Doc[]; metadata: { fromCache: boolean } }>;
  doc(id: string): { set(data: Json): Promise<void>; delete(): Promise<void> };
};
declare global {
  interface Window {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    claude?: { use(name: string): Promise<any> };
  }
}

const KEY = "prospect-map";
const TABLES = {
  pipeline: ["stage", "follow_up", "changed_at"],
  answers: ["question", "answer"],
  notes: ["text"],
  instagram: ["review"],
  linkedin: ["message"],
  outreach: ["at", "kind", "text", "reason"],
  contacts: [
    "name",
    "title",
    "email",
    "phone",
    "source_url",
    "is_edited",
    "is_removed",
  ],
} as const;

const database = () => (store() as unknown as { db: DatabaseSync }).db;

/** Everything the user changed, as documents by id. */
function documents(): Map<string, Json> {
  const db = database();
  const result = new Map<string, Json>();
  for (const [table, columns] of Object.entries(TABLES)) {
    // Contacts that research found are in the snapshot already.
    const where =
      table === "contacts" ? "WHERE is_edited = 1 OR is_removed = 1" : "";
    for (const row of db.prepare(`SELECT * FROM ${table} ${where}`).all()) {
      const id = `company-${row.company_id}`;
      const doc = result.get(id) ?? {};
      ((doc[table] ??= []) as unknown[]).push(columns.map((c) => row[c]));
      result.set(id, doc);
    }
  }
  const sender = store().sender();
  if (sender) result.set("sender-own", sender);
  for (const list of db.prepare("SELECT * FROM lists").all())
    result.set(`list-${list.id}`, {
      name: list.name,
      isDaily: list.is_daily,
      createdAt: list.created_at,
      members: db
        .prepare(
          "SELECT company_id, is_top FROM list_companies WHERE list_id = ? ORDER BY rowid",
        )
        .all(list.id!)
        .map((row) => `${row.is_top}${row.company_id}`),
    });
  return result;
}

function restore(docs: [string, Json][]) {
  const db = database();
  const known = (id: string) => !!store().company(id);
  for (const [key, doc] of docs) {
    const [kind, id] = [
      key.slice(0, key.indexOf("-")),
      key.slice(key.indexOf("-") + 1),
    ];
    if (kind === "company" && known(id)) {
      for (const [table, columns] of Object.entries(TABLES))
        for (const row of (doc[table] ?? []) as (string | number | null)[][])
          db.prepare(
            `INSERT INTO ${table} (company_id, ${columns.join(", ")})
             VALUES (?, ${columns.map(() => "?").join(", ")})
             ON CONFLICT DO UPDATE SET ${columns.map((c) => `${c} = excluded.${c}`).join(", ")}`,
          ).run(id, ...row);
    } else if (kind === "sender") {
      store().saveSender(doc as Sender);
    } else if (kind === "list") {
      db.prepare("INSERT OR IGNORE INTO lists VALUES (?, ?, ?, ?)").run(
        Number(id),
        doc.name as string,
        doc.isDaily as number,
        doc.createdAt as string,
      );
      for (const member of doc.members as string[])
        if (known(member.slice(1)))
          db.prepare(
            "INSERT OR IGNORE INTO list_companies VALUES (?, ?, ?)",
          ).run(Number(id), member.slice(1), Number(member[0]));
    }
  }
}

export type SaveState = "saved" | "saving" | "browser" | "failed";

let collection: Collection | null = null;
let stored = new Map<string, string>();
let report: (state: SaveState) => void = () => {};
let working: Promise<void> | null = null;
let again = false;

/** Puts back what was saved earlier. Later changes are kept only if that worked. */
export async function load(show: (state: SaveState) => void) {
  report = show;
  let docs: [string, Json][] = [];
  try {
    const [db, user] = await within(
      8000,
      Promise.all([window.claude?.use("db"), window.claude?.use("user")]),
    );
    const id = await user?.id();
    if (!db || !id) throw new Error("no database");
    collection = db.collection(`data/users/${id}`) as Collection;
    const found = await within(10_000, collection.get());
    if (found.metadata.fromCache && !found.docs.length)
      throw new Error("not confirmed");
    docs = found.docs.map((doc) => [doc.id, doc.data()!]);
    report("saved");
  } catch {
    collection = null;
    report("browser");
    try {
      docs = Object.entries(JSON.parse(localStorage.getItem(KEY) ?? "{}"));
    } catch {
      // Private windows have no storage.
    }
  }
  restore(docs);
  stored = new Map(docs.map(([id, doc]) => [id, JSON.stringify(doc)]));
}

/** Takes over what the same person did on another device since. True when there was something. */
export async function pull(): Promise<boolean> {
  if (!collection || working || demo.isOn) return false;
  try {
    const found = await within(10_000, collection.get());
    // Something was changed here in the meantime: that goes first.
    if (found.metadata.fromCache || working) return false;
    const fresh = found.docs
      .map((doc): [string, Json] => [doc.id, doc.data()!])
      .filter(([id, doc]) => stored.get(id) !== JSON.stringify(doc));
    for (const [id] of fresh)
      if (id.startsWith("company-"))
        for (const table of Object.keys(TABLES))
          if (table !== "contacts")
            database()
              .prepare(`DELETE FROM ${table} WHERE company_id = ?`)
              .run(id.slice("company-".length));
    restore(fresh);
    for (const [id, doc] of fresh) stored.set(id, JSON.stringify(doc));
    return fresh.length > 0;
  } catch {
    return false;
  }
}

export function save() {
  again = true;
  working ??= write().finally(() => (working = null));
}

async function write() {
  while (again) {
    again = false;
    const now = documents();
    if (!collection) {
      try {
        localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(now)));
      } catch {
        report("failed");
      }
      continue;
    }
    report("saving");
    try {
      for (const [id, doc] of now) {
        const text = JSON.stringify(doc);
        if (stored.get(id) === text) continue;
        await collection.doc(id).set(doc);
        stored.set(id, text);
      }
      for (const id of [...stored.keys()].filter((id) => !now.has(id))) {
        await collection.doc(id).delete();
        stored.delete(id);
      }
      report("saved");
    } catch {
      report("failed");
      return;
    }
  }
}

function within<T>(ms: number, work: Promise<T>): Promise<T> {
  return Promise.race([
    work,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("timeout")), ms),
    ),
  ]);
}
