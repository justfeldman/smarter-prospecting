/**
 * Who is asking, and for which organization. Without accounts this answers only requests made on
 * this computer, as one user. With accounts it wants a sign-in, and APP_URL opens it to others.
 */
import { hasAccounts, sessionFor } from "./accounts.ts";
import type { Db } from "./db.ts";
import { ApiError } from "./errors.ts";

export type Session = {
  userId: string;
  organizationId: string;
  role: "owner" | "member";
};

const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

/** A database inside the app has one user. On a server, PLATFORM_LOCAL_USER has to name them. */
export function localUser(): string {
  const email =
    process.env.PLATFORM_LOCAL_USER ||
    (process.env.PLATFORM_DATABASE_URL ? "" : "owner@prospect-map.invalid");
  if (!email) throw new ApiError(401, "not_signed_in", "Nobody is signed in");
  return email.toLowerCase();
}

export async function memberships(db: Db, email: string): Promise<Session[]> {
  const { rows } = await db.query<Session>(
    `SELECT u.id AS "userId", m.organization_id AS "organizationId", m.role
     FROM users u JOIN organization_members m ON m.user_id = u.id
     WHERE u.email = $1 ORDER BY m.created_at, m.organization_id`,
    [email],
  );
  return rows;
}

/** The address people open the app at, when it runs for more than its own computer. Render tells its own. */
export function appUrl(): URL | null {
  const address = process.env.APP_URL || process.env.RENDER_EXTERNAL_URL;
  return address ? new URL(address) : null;
}

export function checkAddress(headers: Pick<Headers, "get">): void {
  const home = appUrl()?.host;
  const known = (host: string) => LOCAL.test(host) || host === home;
  const origin = headers.get("origin");
  if (
    !known(headers.get("host") ?? "") ||
    (origin && !known(origin.replace(/^https?:\/\//, "")))
  )
    throw new ApiError(
      403,
      "local_only",
      "This app answers only on the computer it runs on",
    );
}

export const COOKIE = "prospect-map";
export function tokenIn(headers: Pick<Headers, "get">): string | null {
  const found = new RegExp(`(?:^|;\\s*)${COOKIE}=([\\w-]+)`).exec(
    headers.get("cookie") ?? "",
  );
  return found?.[1] ?? null;
}

const nobody = () => new ApiError(401, "not_signed_in", "Nobody is signed in");

export async function sessionOf(
  db: Db,
  headers: Pick<Headers, "get">,
): Promise<Session> {
  checkAddress(headers);
  // Open to others, or once somebody has an account, everybody signs in.
  if (appUrl() || (await hasAccounts(db))) {
    const token = tokenIn(headers);
    const session = token && (await sessionFor(db, token));
    if (!session) throw nobody();
    return session;
  }
  const wanted = headers.get("x-organization-id");
  const all = await memberships(db, localUser());
  const session = wanted
    ? all.find(({ organizationId }) => organizationId === wanted)
    : all[0];
  if (!session)
    throw new ApiError(
      403,
      "not_a_member",
      "You are not a member of this organization",
    );
  return session;
}
