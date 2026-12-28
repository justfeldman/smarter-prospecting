/** Usage: node platform/migrate.ts up | down [--delete-data] | status */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import type pg from "pg";
import { connect, transaction } from "./db.ts";

const FOLDER = `${import.meta.dirname}/migrations`;

function migrations() {
  return readdirSync(FOLDER)
    .filter((file) => file.endsWith(".up.sql"))
    .sort()
    .map((file) => {
      const up = readFileSync(`${FOLDER}/${file}`, "utf8");
      return {
        version: file.replace(".up.sql", ""),
        up,
        down: readFileSync(
          `${FOLDER}/${file.replace(".up.", ".down.")}`,
          "utf8",
        ),
        checksum: createHash("sha256").update(up).digest("hex"),
      };
    });
}

async function applied(pool: pg.Pool): Promise<Map<string, string>> {
  await pool.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())`);
  const { rows } = await pool.query<{ version: string; checksum: string }>(
    "SELECT version, checksum FROM schema_migrations",
  );
  return new Map(rows.map((row) => [row.version, row.checksum]));
}

/** Applies what is missing and returns it. */
export async function up(pool: pg.Pool): Promise<string[]> {
  const before = await applied(pool);
  const done: string[] = [];
  for (const { version, up, checksum } of migrations()) {
    const known = before.get(version);
    if (known && known !== checksum)
      throw new Error(`${version} was edited after it ran. Add a new one.`);
    if (known) continue;
    await transaction(pool, async (db) => {
      await db.query(up);
      await db.query(
        "INSERT INTO schema_migrations (version, checksum) VALUES ($1, $2)",
        [version, checksum],
      );
    });
    done.push(version);
  }
  return done;
}

/** Takes back every migration, newest first. */
export async function down(
  pool: pg.Pool,
  deleteData = false,
): Promise<string[]> {
  const before = await applied(pool);
  const known = migrations().filter(({ version }) => before.has(version));
  if (!deleteData && before.has("001_organizations")) {
    const { rows } = await pool.query("SELECT 1 FROM organizations LIMIT 1");
    if (rows.length)
      throw new Error(
        "This would delete everything in the database. Make a backup, then add --delete-data.",
      );
  }
  for (const { version, down } of known.toReversed())
    await transaction(pool, async (db) => {
      await db.query(down);
      await db.query("DELETE FROM schema_migrations WHERE version = $1", [
        version,
      ]);
    });
  return known.map(({ version }) => version).reverse();
}

if (import.meta.main) {
  const pool = connect();
  const [command, flag] = process.argv.slice(2);
  try {
    if (command === "up")
      console.log("Applied:", (await up(pool)).join(", ") || "nothing new");
    else if (command === "down")
      console.log(
        "Taken back:",
        (await down(pool, flag === "--delete-data")).join(", ") || "nothing",
      );
    else {
      const done = await applied(pool);
      for (const { version } of migrations())
        console.log(done.has(version) ? "applied" : "missing", version);
    }
  } catch (error) {
    console.error((error as Error).message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
