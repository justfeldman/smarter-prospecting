/** Reads the file that Prospect Map kept its data in before. The file itself is never changed. */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Listing } from "../src/data/directory.ts";
import type { Evidence, Round, SavedFindings } from "../src/data/model.ts";
import type { OldData } from "./import.ts";
import { MIGRATIONS } from "./old-file.ts";
import { checkRun, FULL, fullRun, unavailableRun } from "./research.ts";

export function readProspectMapFile(file: string): OldData {
  const folder = mkdtempSync(join(tmpdir(), "prospect-map-"));
  const copy = join(folder, "copy.db");
  try {
    const original = new DatabaseSync(file, { readOnly: true });
    try {
      original.prepare("VACUUM INTO ?").run(copy);
    } finally {
      original.close();
    }
    const db = new DatabaseSync(copy);
    try {
      const version = db.prepare("PRAGMA user_version").get()!
        .user_version as number;
      if (version > MIGRATIONS.length)
        throw new Error("This file was saved by a newer version of the app");
      for (const step of MIGRATIONS.slice(version)) db.exec(step);
      return read(db);
    } finally {
      db.close();
    }
  } finally {
    rmSync(folder, { recursive: true });
  }
}

function read(db: DatabaseSync): OldData {
  const all = <T>(sql: string) => db.prepare(sql).all() as T[];
  return {
    listings: all<Listing & { seen_at: string }>("SELECT * FROM companies").map(
      ({ seen_at, ...listing }) => ({
        ...listing,
        // An empty date asks for a new reading of the directory.
        seenAt: seen_at || "1970-01-01T00:00:00Z",
      }),
    ),
    runs: [
      ...all<{
        company_id: string;
        finished_at: string;
        reason: string;
        evidence: string | null;
      }>("SELECT * FROM checks WHERE status <> 'queued'").map((row) =>
        checkRun(
          row.company_id,
          row.evidence
            ? { evidence: JSON.parse(row.evidence) as Evidence[] }
            : { reason: row.reason },
          row.finished_at,
        ),
      ),
      ...all<{
        company_id: string;
        finished_at: string;
        reason: string;
        findings: string | null;
      }>("SELECT * FROM research WHERE status <> 'queued'").map((row) =>
        row.findings
          ? fullRun(
              row.company_id,
              JSON.parse(row.findings) as SavedFindings,
              row.finished_at,
            )
          : unavailableRun(row.company_id, FULL, row.reason, row.finished_at),
      ),
    ],
    people: all<Record<string, string | null>>(
      `SELECT p.*, r.finished_at AS at FROM contacts p
       LEFT JOIN research r ON r.company_id = p.company_id ORDER BY p.id`,
    ).map((row) => ({
      company: row.company_id!,
      name: row.name!,
      title: row.title,
      email: row.email,
      phone: row.phone,
      source: row.source_url,
      at: row.at,
      edited: !!row.is_edited,
      removed: !!row.is_removed,
    })),
    stages: all(
      "SELECT company_id AS company, stage, follow_up AS next FROM pipeline",
    ),
    answers: all("SELECT company_id AS company, question, answer FROM answers"),
    notes: all(
      "SELECT company_id AS company, text FROM notes WHERE trim(text) <> ''",
    ),
    rounds: all<Omit<Round, "isNewGround"> & { is_new_ground: number }>(
      "SELECT * FROM growth_rounds",
    ).map(({ is_new_ground, ...round }) => ({
      ...round,
      isNewGround: !!is_new_ground,
    })),
    lists: all<{ id: number; name: string; is_daily: number }>(
      "SELECT * FROM lists ORDER BY id",
    ).map(({ id, name, is_daily }) => ({
      name,
      isDaily: !!is_daily,
      members: all<{ company: string; top: number }>(
        `SELECT company_id AS company, is_top AS top FROM list_companies
         WHERE list_id = ${id} ORDER BY rowid`,
      ).map(({ company, top }) => ({ company, top: !!top })),
    })),
  };
}
