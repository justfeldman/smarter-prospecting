import pg from "pg";
import type { Database, Db } from "./db.ts";

// Dates stay as written, such as 2026-12-28. The driver would turn them into local midnights.
pg.types.setTypeParser(pg.types.builtins.DATE, (value) => value);
pg.types.setTypeParser(pg.types.builtins.TIMESTAMPTZ, (value) =>
  new Date(value).toISOString(),
);

export function connectToServer(url: string): Database {
  const pool = new pg.Pool({ connectionString: url, max: 10 });
  const on =
    (target: pg.Pool | pg.PoolClient): Db["query"] =>
    async (sql, values) => {
      const { rows, rowCount } = await target.query(sql, values);
      return { rows, rowCount: rowCount ?? 0 };
    };
  return {
    query: on(pool),
    async transaction(work) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const result = await work({ query: on(client) });
        await client.query("COMMIT");
        return result;
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
    },
    end: () => pool.end(),
  };
}
