/** Accounts: making one, signing in, and inviting somebody. Nobody needs one on their own computer. */
import {
  createHash,
  randomBytes,
  scrypt,
  type ScryptOptions,
  timingSafeEqual,
} from "node:crypto";
import type { Database, Db } from "./db.ts";
import { ApiError } from "./errors.ts";
import type { Session } from "./session.ts";

const DAY = 86_400_000;
const STAY = 60 * DAY;
const LINK = 7 * DAY;
export const PASSWORD_LENGTH = 10;

const COST = { N: 2 ** 15, r: 8, p: 3, maxmem: 64 * 2 ** 20 };
const derive = (password: string, salt: Buffer, options: ScryptOptions) =>
  new Promise<Buffer>((resolve, reject) =>
    scrypt(password.normalize("NFKC"), salt, 32, options, (error, key) =>
      error ? reject(error) : resolve(key),
    ),
  );

async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt, COST);
  return `scrypt$${salt.toString("base64")}$${key.toString("base64")}`;
}

async function isPassword(password: string, hash: string): Promise<boolean> {
  const [, salt, key] = hash.split("$");
  const expected = Buffer.from(key, "base64");
  return timingSafeEqual(
    await derive(password, Buffer.from(salt, "base64"), COST),
    expected,
  );
}

const fingerprint = (token: string) =>
  createHash("sha256").update(token).digest("hex");
const newToken = () => randomBytes(32).toString("base64url");
const after = (time: number) => new Date(Date.now() + time).toISOString();

const refuse = (code: string, message: string) =>
  new ApiError(422, code, message);

/** Whether somebody made an account, so that everybody has to sign in. */
export async function hasAccounts(db: Db): Promise<boolean> {
  const { rowCount } = await db.query(
    "SELECT 1 FROM users WHERE password_hash IS NOT NULL LIMIT 1",
  );
  return !!rowCount;
}

async function begin(db: Db, organizationId: string, userId: string) {
  const token = newToken();
  await db.query("DELETE FROM sign_ins WHERE expires_at < now()");
  await db.query(
    `INSERT INTO sign_ins (token_hash, organization_id, user_id, expires_at)
     VALUES ($1, $2, $3, $4)`,
    [fingerprint(token), organizationId, userId, after(STAY)],
  );
  return token;
}

/** Wrong passwords for one address, so that nobody can try many. */
const failures = new Map<string, { count: number; until: number }>();
const TRIES = 5;
const WAIT = 15 * 60_000;
const NOBODY = hashPassword(newToken());

/** Signs in and returns the secret that the browser keeps. */
export async function signIn(
  db: Database,
  email: string,
  password: string,
): Promise<string> {
  const address = email.trim().toLowerCase();
  const now = Date.now();
  const before = failures.get(address);
  const failed = before && before.until > now ? before.count : 0;
  if (failed >= TRIES)
    throw refuse(
      "too_many",
      "Too many wrong passwords. Try again in 15 minutes.",
    );
  // Counted before the answer is known, so that many tries at once count too.
  if (failures.size > 10_000) failures.clear();
  failures.set(address, { count: failed + 1, until: now + WAIT });
  const { rows } = await db.query<{
    user: string;
    organization: string;
    hash: string;
  }>(
    `SELECT u.id AS "user", m.organization_id AS organization, u.password_hash AS hash
     FROM users u JOIN organization_members m ON m.user_id = u.id
     WHERE u.email = $1 AND u.password_hash IS NOT NULL
     ORDER BY m.created_at, m.organization_id LIMIT 1`,
    [address],
  );
  // The same work for an unknown address, so that the time does not tell who has an account.
  const right = await isPassword(password, rows[0]?.hash ?? (await NOBODY));
  if (!rows[0] || !right)
    throw refuse("wrong", "That email address or password is not right.");
  failures.delete(address);
  return begin(db, rows[0].organization, rows[0].user);
}

export async function signOut(db: Db, token: string): Promise<void> {
  await db.query("DELETE FROM sign_ins WHERE token_hash = $1", [
    fingerprint(token),
  ]);
}

/** Who holds this secret, or null when it is no longer good. */
export async function sessionFor(
  db: Db,
  token: string,
): Promise<Session | null> {
  const { rows } = await db.query<Session & { stale: boolean }>(
    `SELECT s.user_id AS "userId", s.organization_id AS "organizationId", m.role,
       s.last_seen_at < now() - interval '5 minutes' AS stale
     FROM sign_ins s JOIN organization_members m
       ON m.user_id = s.user_id AND m.organization_id = s.organization_id
     WHERE s.token_hash = $1 AND s.expires_at > now()`,
    [fingerprint(token)],
  );
  if (!rows[0]) return null;
  const { stale, ...session } = rows[0];
  if (stale)
    await db.query(
      "UPDATE sign_ins SET last_seen_at = now(), expires_at = $2 WHERE token_hash = $1",
      [fingerprint(token), after(STAY)],
    );
  return session;
}

const ownersOnly = ({ role }: Session) => {
  if (role !== "owner")
    throw new ApiError(403, "owners_only", "Only an owner can do this");
};

/** Makes the secret of a link for somebody new, or for a member who needs another password. */
export async function invite(
  db: Db,
  session: Session,
  person: { name: string } | { userId: string },
): Promise<string> {
  ownersOnly(session);
  const token = newToken();
  const { rowCount } = await ("userId" in person
    ? db.query(
        `INSERT INTO invitations (token_hash, organization_id, user_id, name, role, expires_at)
         SELECT $1, m.organization_id, m.user_id, u.name, m.role, $4
         FROM organization_members m JOIN users u ON u.id = m.user_id
         WHERE m.organization_id = $2 AND m.user_id = $3`,
        [
          fingerprint(token),
          session.organizationId,
          person.userId,
          after(LINK),
        ],
      )
    : db.query(
        `INSERT INTO invitations (token_hash, organization_id, name, role, expires_at)
         VALUES ($1, $2, $3, 'member', $4)`,
        [
          fingerprint(token),
          session.organizationId,
          person.name.trim(),
          after(LINK),
        ],
      ));
  if (!rowCount) throw refuse("not_a_member", "They are not a member.");
  return token;
}

export type Invitation = {
  organizationId: string;
  organization: string;
  /** Null for somebody new. */
  userId: string | null;
  name: string;
  role: Session["role"];
  /** The address of a member. Null when they still have to give one. */
  email: string | null;
};

const PLACEHOLDER = "%.invalid";

export async function findInvitation(
  db: Db,
  token: string,
): Promise<Invitation | null> {
  const { rows } = await db.query<Invitation>(
    `SELECT i.organization_id AS "organizationId", o.name AS organization, i.user_id AS "userId",
       i.name, i.role, CASE WHEN u.email NOT LIKE '${PLACEHOLDER}' THEN u.email END AS email
     FROM invitations i JOIN organizations o ON o.id = i.organization_id
     LEFT JOIN users u ON u.id = i.user_id
     WHERE i.token_hash = $1 AND i.used_at IS NULL AND i.expires_at > now()`,
    [fingerprint(token)],
  );
  return rows[0] ?? null;
}

export type NewAccount = { name: string; email: string; password: string };

function check({ name, email, password }: NewAccount): NewAccount {
  const clean = { name: name.trim(), email: email.trim().toLowerCase() };
  if (!clean.name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean.email))
    throw refuse("incomplete", "Fill in your name and email address.");
  if (password.length < PASSWORD_LENGTH || password.length > 200)
    throw refuse(
      "short",
      `Choose a password of at least ${PASSWORD_LENGTH} characters.`,
    );
  return { ...clean, password };
}

/** Gives a user that exists a name, an address and a password, and signs out every browser. */
async function claim(
  db: Db,
  userId: string,
  account: NewAccount,
  hash: string,
) {
  const taken = await db.query(
    "SELECT 1 FROM users WHERE email = $1 AND id <> $2",
    [account.email, userId],
  );
  if (taken.rowCount)
    throw refuse("taken", "Somebody already uses that email address.");
  await db.query(
    "UPDATE users SET name = $2, email = $3, password_hash = $4 WHERE id = $1",
    [userId, account.name, account.email, hash],
  );
  await db.query("DELETE FROM sign_ins WHERE user_id = $1", [userId]);
}

/** The first account, for the person who used the app without one. Their work stays theirs. */
export async function makeFirstAccount(
  db: Database,
  session: Session,
  account: NewAccount,
): Promise<string> {
  const valid = check(account);
  const hash = await hashPassword(valid.password);
  return db.transaction(async (tx) => {
    await tx.query("SELECT 1 FROM organizations WHERE id = $1 FOR UPDATE", [
      session.organizationId,
    ]);
    if (await hasAccounts(tx))
      throw refuse("exists", "There is an account already. Sign in.");
    await claim(tx, session.userId, valid, hash);
    return begin(tx, session.organizationId, session.userId);
  });
}

/** Uses a link once: makes the account and signs in. */
export async function join(
  db: Database,
  token: string,
  account: NewAccount,
): Promise<string> {
  const invitation = await findInvitation(db, token);
  const valid = check({
    ...account,
    email: invitation?.email ?? account.email,
  });
  const hash = await hashPassword(valid.password);
  return db.transaction(async (tx) => {
    const { rowCount } = await tx.query(
      `UPDATE invitations SET used_at = now()
       WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now()`,
      [fingerprint(token)],
    );
    if (!invitation || !rowCount)
      throw refuse(
        "expired",
        "This link was used already or is too old. Ask for a new one.",
      );
    const { organizationId, role } = invitation;
    let { userId } = invitation;
    if (userId) await claim(tx, userId, valid, hash);
    else {
      const known = await tx.query<{ id: string; hash: string | null }>(
        "SELECT id, password_hash AS hash FROM users WHERE email = $1",
        [valid.email],
      );
      const [user] = known.rows;
      if (user) {
        // Somebody who was here before proves it with their password.
        if (!user.hash || !(await isPassword(valid.password, user.hash)))
          throw refuse(
            "taken",
            "That address had an account before. Use its password, or another address.",
          );
        userId = user.id;
      } else {
        const { rows } = await tx.query<{ id: string }>(
          "INSERT INTO users (email, name, password_hash) VALUES ($1, $2, $3) RETURNING id",
          [valid.email, valid.name, hash],
        );
        userId = rows[0].id;
      }
      await tx.query(
        `INSERT INTO organization_members (organization_id, user_id, role)
         VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
        [organizationId, userId, role],
      );
    }
    return begin(tx, organizationId, userId);
  });
}

/** Takes somebody's access away at once. What they did stays on record. */
export async function removeMember(
  db: Database,
  session: Session,
  userId: string,
): Promise<void> {
  ownersOnly(session);
  if (userId === session.userId)
    throw refuse("yourself", "You cannot remove yourself.");
  await db.transaction(async (tx) => {
    const values = [session.organizationId, userId];
    await tx.query(
      "DELETE FROM organization_members WHERE organization_id = $1 AND user_id = $2",
      values,
    );
    await tx.query(
      "DELETE FROM invitations WHERE organization_id = $1 AND user_id = $2",
      values,
    );
  });
}
