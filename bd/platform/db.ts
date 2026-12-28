import pg from "pg";

// Dates stay as written, such as 2026-12-28. The driver would turn them into local midnights.
pg.types.setTypeParser(pg.types.builtins.DATE, (value) => value);
pg.types.setTypeParser(pg.types.builtins.TIMESTAMPTZ, (value) =>
  new Date(value).toISOString(),
);

export type Db = Pick<pg.PoolClient, "query">;

export class NotConfigured extends Error {}

export function connect(url = process.env.PLATFORM_DATABASE_URL): pg.Pool {
  if (!url) throw new NotConfigured("PLATFORM_DATABASE_URL is not set");
  return new pg.Pool({ connectionString: url, max: 10 });
}

// Development reloads modules; the connections have to outlive them.
const shared = globalThis as { platformPool?: pg.Pool };
export const pool = () => (shared.platformPool ??= connect());

export async function transaction<T>(
  from: pg.Pool,
  work: (db: Db) => Promise<T>,
): Promise<T> {
  const client = await from.connect();
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
