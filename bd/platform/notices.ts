/** Until when somebody has seen what companies answered. What is new differs for each member. */
import type { Db } from "./db.ts";
import type { Session } from "./session.ts";

export async function noticesSeenAt(
  db: Db,
  { organizationId, userId }: Session,
): Promise<string> {
  const { rows } = await db.query<{ at: string }>(
    `SELECT notices_seen_at AS at FROM organization_members
     WHERE organization_id = $1 AND user_id = $2`,
    [organizationId, userId],
  );
  return rows[0].at;
}

/** Never goes back, so an old tab cannot make things new again. */
export async function saveNoticesSeen(
  db: Db,
  { organizationId, userId }: Session,
  at: string,
): Promise<void> {
  await db.query(
    `UPDATE organization_members SET notices_seen_at = greatest(notices_seen_at, $3::timestamptz)
     WHERE organization_id = $1 AND user_id = $2`,
    [organizationId, userId, at],
  );
}
