/**
 * Who is asking, and for which organization. There is no sign-in yet, so this answers only
 * requests made on this computer, as one user. Replace `localUser` with a real sign-in before the
 * app runs anywhere else.
 */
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

export async function sessionOf(
  db: Db,
  headers: Pick<Headers, "get">,
): Promise<Session> {
  const email = localUser();
  const origin = headers.get("origin");
  if (
    !LOCAL.test(headers.get("host") ?? "") ||
    (origin && !LOCAL.test(origin.replace(/^https?:\/\//, "")))
  )
    throw new ApiError(
      403,
      "local_only",
      "This app answers only on the computer it runs on",
    );
  const wanted = headers.get("x-organization-id");
  const all = await memberships(db, email);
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
