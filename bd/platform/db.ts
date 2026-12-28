/**
 * One PostgreSQL database, in one of two places: inside the app, as files in `data/platform`, or on
 * a server, when PLATFORM_DATABASE_URL gives its address. The rest of the code cannot tell.
 */
export type Row = Record<string, unknown>;
export type Db = {
  query<T = Row>(
    sql: string,
    values?: unknown[],
  ): Promise<{ rows: T[]; rowCount: number }>;
};
export type Database = Db & {
  /** All of the work is saved, or none of it. Inside, use only the `db` that it gives. */
  transaction<T>(work: (db: Db) => Promise<T>): Promise<T>;
  end(): Promise<void>;
};

export const EMBEDDED = "data/platform";

export async function connect(
  url = process.env.PLATFORM_DATABASE_URL,
): Promise<Database> {
  if (url) return (await import("./server.ts")).connectToServer(url);
  return (await import("./embedded.ts")).openEmbedded(
    process.env.PLATFORM_DATA ?? EMBEDDED,
  );
}

export const transaction = <T>(
  database: Database,
  work: (db: Db) => Promise<T>,
): Promise<T> => database.transaction(work);
