import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Database } from "./db.ts";
import { openPglite } from "./pglite.ts";

/** Opens the database in this folder. Two programs in the same files would damage them. */
export async function openEmbedded(folder: string): Promise<Database> {
  const path = resolve(/* turbopackIgnore: true */ folder);
  mkdirSync(dirname(path), { recursive: true });
  const release = claim(path);
  try {
    const database = await openPglite({ dataDir: path });
    return {
      ...database,
      async end() {
        await database.end();
        release();
      },
    };
  } catch (error) {
    release();
    throw error;
  }
}

/**
 * Locks an empty SQLite file next to the folder. The system lets go of it when the program stops,
 * however it stops, so nothing is ever left to clean up.
 */
function claim(path: string): () => void {
  // An app that was just closed gets a moment to finish.
  const lock = new DatabaseSync(`${path}.lock`, { timeout: 3000 });
  try {
    lock.exec("BEGIN EXCLUSIVE");
  } catch {
    lock.close();
    throw new Error(
      `Prospect Map is open already, and only one program can use ${path} at a time. Close the other one first.`,
    );
  }
  return () => lock.close();
}
