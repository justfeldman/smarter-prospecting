/** Usage: node platform/migrate.ts up | down [--delete-data] | status */
import type { Database, Db } from "./db.ts";
import { type Migration, migrations } from "./migrations.ts";

async function applied(db: Db): Promise<Map<string, string>> {
  await db.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())`);
  const { rows } = await db.query<{ version: string; checksum: string }>(
    "SELECT version, checksum FROM schema_migrations",
  );
  return new Map(rows.map((row) => [row.version, row.checksum]));
}

async function checksum(text: string): Promise<string> {
  const hash = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(text),
  );
  return [...new Uint8Array(hash)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

/** Applies what is missing and returns it. All or nothing, and one program at a time. */
export async function up(
  database: Database,
  all: Migration[] = migrations(),
): Promise<string[]> {
  return database.transaction(async (db) => {
    await db.query("SELECT pg_advisory_xact_lock(724311)");
    const before = await applied(db);
    const done: string[] = [];
    for (const { version, up } of all) {
      const known = before.get(version);
      const sum = await checksum(up);
      if (known && known !== sum)
        throw new Error(`${version} was edited after it ran. Add a new one.`);
      if (known) continue;
      await db.query(up);
      await db.query(
        "INSERT INTO schema_migrations (version, checksum) VALUES ($1, $2)",
        [version, sum],
      );
      done.push(version);
    }
    return done;
  });
}

/** Takes back every migration, newest first. */
export async function down(
  database: Database,
  deleteData = false,
): Promise<string[]> {
  return database.transaction(async (db) => {
    const before = await applied(db);
    const known = migrations().filter(({ version }) => before.has(version));
    if (!deleteData && before.has("001_organizations")) {
      const { rows } = await db.query("SELECT 1 FROM organizations LIMIT 1");
      if (rows.length)
        throw new Error(
          "This would delete everything in the database. Make a backup, then add --delete-data.",
        );
    }
    const done: string[] = [];
    for (const { version, down } of known.toReversed()) {
      await db.query(down);
      await db.query("DELETE FROM schema_migrations WHERE version = $1", [
        version,
      ]);
      done.push(version);
    }
    return done;
  });
}

export async function status(database: Database): Promise<string[]> {
  const done = await applied(database);
  return migrations().map(
    ({ version }) => `${done.has(version) ? "applied" : "missing"} ${version}`,
  );
}
