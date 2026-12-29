/** Gets the database ready when the app starts: tables, the user, and data from before. */
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { connect, type Database } from "./db.ts";
import { bring } from "./import.ts";
import { ApiError } from "./errors.ts";
import { up } from "./migrate.ts";
import { readProspectMapFile } from "./prospect-map-file.ts";
import { hasAccounts, invite } from "./accounts.ts";
import { appUrl, localUser, memberships, type Session } from "./session.ts";
import { ensureOrganization } from "./organizations.ts";

const ORGANIZATION = "My business";
const OLD_FILE = "prospects.db";

/** The local user's session. Somebody new gets an organization of their own, if they may. */
export async function ensureSession(
  database: Database,
  mayJoin = true,
): Promise<Session> {
  const user = localUser();
  const [known] = await memberships(database, user);
  if (known) return known;
  // The first user may have made an account since, under an address of their own.
  const { rows } = await database.query<{ email: string }>(
    `SELECT u.email FROM users u JOIN organization_members m ON m.user_id = u.id
     WHERE u.password_hash IS NOT NULL AND m.role = 'owner' ORDER BY m.created_at, u.id LIMIT 1`,
  );
  if (rows[0]) return (await memberships(database, rows[0].email))[0];
  if (!mayJoin)
    throw new ApiError(
      403,
      "not_a_member",
      `${user} is not a member of an organization. Use the import command to add them.`,
    );
  await ensureOrganization(database, ORGANIZATION, user, "Owner");
  return (await memberships(database, user))[0];
}

async function setUp(): Promise<Database> {
  const database = await connect();
  try {
    await prepare(database);
    return database;
  } catch (error) {
    await database.end();
    throw error;
  }
}

async function prepare(database: Database): Promise<void> {
  await up(database);
  // On a server, only the first user is let in without being asked.
  const others = await database.query("SELECT 1 FROM organizations LIMIT 1");
  const { organizationId } = await ensureSession(
    database,
    !process.env.PLATFORM_DATABASE_URL || !others.rowCount,
  );
  const file = resolve(
    /* turbopackIgnore: true */ process.env.PROSPECT_DB ?? `data/${OLD_FILE}`,
  );
  const before = await database.query(
    "SELECT 1 FROM imports WHERE organization_id = $1 AND source = $2",
    [organizationId, OLD_FILE],
  );
  // Once: after that this database is the newer one.
  if (!before.rowCount && existsSync(/* turbopackIgnore: true */ file)) {
    const { added } = await bring(
      database,
      organizationId,
      readProspectMapFile(file),
      OLD_FILE,
    );
    console.log(`Brought ${added} companies over from ${file}`);
  }
  // A server counts its rows by itself. Without that, large questions take minutes.
  if (!process.env.PLATFORM_DATABASE_URL) await database.query("ANALYZE");
}

/** On a new shared copy nobody can sign in yet. Whoever runs it finds the owner's link in its log. */
export async function welcomeOwner(database: Database): Promise<void> {
  const home = appUrl();
  if (!home || (await hasAccounts(database))) return;
  const session = await ensureSession(database, false);
  const token = await invite(database, session, session);
  console.log(
    `Make the owner's account here. It works once, for seven days: ${home.origin}/join/${token}`,
  );
}

// Development reloads modules; the open database has to outlive them.
const shared = globalThis as { platform?: Promise<Database> };

export function platform(): Promise<Database> {
  return (shared.platform ??= setUp().catch((error) => {
    // The next request tries again.
    shared.platform = undefined;
    throw error;
  }));
}
