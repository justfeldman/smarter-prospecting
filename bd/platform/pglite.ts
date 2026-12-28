/** PostgreSQL compiled to run inside another program, or a browser page. */
import {
  PGlite,
  type PGliteOptions,
  type Transaction,
  types,
} from "@electric-sql/pglite";
import type { Database, Db } from "./db.ts";

export async function openPglite(options: PGliteOptions): Promise<Database> {
  const lite = await PGlite.create({
    ...options,
    parsers: {
      [types.DATE]: (value) => value,
      [types.TIMESTAMPTZ]: (value) => new Date(value).toISOString(),
    },
  });
  const on =
    (target: PGlite | Transaction): Db["query"] =>
    async <T>(sql: string, values?: unknown[]) => {
      // Only without values may there be several statements.
      const result = values
        ? await target.query<T>(sql, values)
        : (await target.exec(sql)).at(-1);
      const rows = (result?.rows ?? []) as T[];
      return { rows, rowCount: result?.affectedRows || rows.length };
    };
  return {
    query: on(lite),
    transaction: (work) => lite.transaction((tx) => work({ query: on(tx) })),
    end: () => lite.close(),
  };
}
