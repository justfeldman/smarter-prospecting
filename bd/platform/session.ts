/**
 * Who is asking, and for which organization. There is no sign-in yet, so this answers only
 * requests made on this computer, as the one user named in PLATFORM_LOCAL_USER. Replace
 * `localUser` with a real sign-in before the app runs anywhere else.
 */
import type { Db } from "./db.ts";
import { ApiError } from "./errors.ts";

export type Session = {
  userId: string;
  organizationId: string;
  role: "owner" | "member";
};

const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

function localUser(request: Request): string {
  const email = process.env.PLATFORM_LOCAL_USER;
  if (!email) throw new ApiError(401, "not_signed_in", "Nobody is signed in");
  const origin = request.headers.get("origin");
  if (
    !LOCAL.test(request.headers.get("host") ?? "") ||
    (origin && !LOCAL.test(origin.replace(/^https?:\/\//, "")))
  )
    throw new ApiError(
      403,
      "local_only",
      "This API answers only on the computer it runs on",
    );
  return email.toLowerCase();
}

export async function sessionOf(db: Db, request: Request): Promise<Session> {
  const email = localUser(request);
  const wanted = request.headers.get("x-organization-id");
  const { rows } = await db.query<Session>(
    `SELECT u.id AS "userId", m.organization_id AS "organizationId", m.role
     FROM users u JOIN organization_members m ON m.user_id = u.id
     WHERE u.email = $1 ORDER BY m.created_at, m.organization_id`,
    [email],
  );
  const session = wanted
    ? rows.find((row) => row.organizationId === wanted)
    : rows[0];
  if (!session)
    throw new ApiError(
      403,
      "not_a_member",
      "You are not a member of this organization",
    );
  return session;
}
