import type { Db } from "./db.ts";

/** Finds or makes an organization, its user, and the membership. */
export async function ensureOrganization(
  db: Db,
  name: string,
  email: string,
  userName: string,
): Promise<string> {
  await db.query(
    "INSERT INTO organizations (name) VALUES ($1) ON CONFLICT DO NOTHING",
    [name],
  );
  await db.query(
    "INSERT INTO users (email, name) VALUES ($1, $2) ON CONFLICT DO NOTHING",
    [email.toLowerCase(), userName],
  );
  const { rows } = await db.query<{ id: string }>(
    `WITH found AS (SELECT o.id AS organization_id, u.id AS user_id
       FROM organizations o, users u WHERE o.name = $1 AND u.email = $2),
     joined AS (INSERT INTO organization_members (organization_id, user_id, role)
       SELECT organization_id, user_id, 'owner' FROM found ON CONFLICT DO NOTHING)
     SELECT organization_id AS id FROM found`,
    [name, email.toLowerCase()],
  );
  return rows[0].id;
}
