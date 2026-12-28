/** Empty databases for the tests: one inside the test, and a real server when an address is given. */
import { type Database } from "./db.ts";
import { down, up } from "./migrate.ts";
import { openPglite } from "./pglite.ts";
import { connectToServer } from "./server.ts";

/** PLATFORM_TEST_DATABASE_URL is a scratch database: everything in it is deleted. */
const url = process.env.PLATFORM_TEST_DATABASE_URL;

export const DATABASES: [string, () => Promise<Database>][] = [
  ["inside the app", () => openPglite({})],
  ...(url
    ? [
        ["server", async () => connectToServer(url)] as [
          string,
          () => Promise<Database>,
        ],
      ]
    : []),
];

export async function empty(open: () => Promise<Database>): Promise<Database> {
  const database = await open();
  await down(database, true);
  await up(database);
  return database;
}
