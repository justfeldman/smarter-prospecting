/** What each member did, for the owner. A member sees only their own. */
import type { OutreachEvent } from "../src/features/news/edition.ts";
import type { Db } from "./db.ts";
import { LISTING } from "./directory.ts";
import type { Session } from "./session.ts";

export type MemberProgress = {
  userId: string;
  name: string;
  email: string;
  role: Session["role"];
  hasAccount: boolean;
  lastSeen: string | null;
  companies: number;
  emails: number;
  calls: number;
  visits: number;
  talks: number;
  messages: number;
  replies: number;
  meetings: number;
  clients: number;
};

export type Step = {
  at: string;
  name: string;
  kind: string;
  companyId: string;
  company: string;
};

/** Null for a member, who may only see themselves. */
const only = ({ role, userId }: Session) => (role === "owner" ? null : userId);

export async function progress(
  db: Db,
  session: Session,
  since: string,
): Promise<MemberProgress[]> {
  const count = (type: string) =>
    `count(a.id) FILTER (WHERE a.type = '${type}')::int`;
  const { rows } = await db.query<MemberProgress>(
    `SELECT u.id AS "userId", u.name, u.email, m.role, u.password_hash IS NOT NULL AS "hasAccount",
       (SELECT max(last_seen_at) FROM sign_ins s
        WHERE s.user_id = u.id AND s.organization_id = m.organization_id) AS "lastSeen",
       count(DISTINCT a.company_id) FILTER (WHERE a.type IN ('email', 'call', 'visit', 'dm', 'linkedin'))::int AS companies,
       ${count("email")} AS emails, ${count("call")} AS calls, ${count("visit")} AS visits, ${count("dm")} + ${count("linkedin")} AS messages, ${count("talk")} AS talks,
       ${count("reply")} AS replies, ${count("meeting")} AS meetings,
       count(DISTINCT a.company_id) FILTER (WHERE a.type = 'status_change'
         AND a.details ->> 'to' = 'won')::int AS clients
     FROM organization_members m JOIN users u ON u.id = m.user_id
     LEFT JOIN activities a ON a.organization_id = m.organization_id AND a.user_id = u.id
       AND a.occurred_at >= $2 AND a.removed_at IS NULL AND a.type IN ('email', 'call', 'visit', 'dm', 'linkedin', 'talk', 'reply', 'meeting', 'status_change')
     WHERE m.organization_id = $1 AND ($3::uuid IS NULL OR u.id = $3)
     GROUP BY m.organization_id, m.role, m.created_at, u.id
     ORDER BY m.created_at, u.id`,
    [session.organizationId, since, only(session)],
  );
  return rows;
}

/** The latest things that passed between companies and us. */
export async function latestSteps(
  db: Db,
  session: Session,
  limit: number,
): Promise<Step[]> {
  const { rows } = await db.query<Step>(
    `SELECT a.occurred_at AS at, u.name, a.type AS kind, c.name AS company,
       coalesce((SELECT external_id FROM company_identifiers i
         WHERE i.company_id = c.id AND i.source = '${LISTING}'
         ORDER BY i.created_at DESC, external_id LIMIT 1), c.id::text) AS "companyId"
     FROM activities a JOIN users u ON u.id = a.user_id JOIN companies c ON c.id = a.company_id
     WHERE a.organization_id = $1 AND a.removed_at IS NULL AND a.type IN ('email', 'call', 'visit', 'dm', 'linkedin', 'talk', 'reply', 'meeting')
       AND c.deleted_at IS NULL AND ($2::uuid IS NULL OR a.user_id = $2)
     ORDER BY a.occurred_at DESC, a.created_at DESC LIMIT $3`,
    [session.organizationId, only(session), limit],
  );
  return rows;
}

/** The whole log of outreach, oldest first, with who became a client and who is not a fit. */
export async function outreachEvents(
  db: Db,
  { organizationId }: Session,
): Promise<OutreachEvent[]> {
  const { rows } = await db.query<OutreachEvent>(
    `SELECT a.occurred_at AS at, c.name AS company, c.city, u.name AS by,
       CASE a.details ->> 'to' WHEN 'won' THEN 'client' WHEN 'not_a_fit' THEN 'no'
         ELSE a.type END AS kind,
       CASE WHEN a.type = 'status_change' THEN ''
         ELSE coalesce(a.details ->> 'text', a.summary) END AS text,
       coalesce((SELECT external_id FROM company_identifiers i
         WHERE i.company_id = c.id AND i.source = '${LISTING}'
         ORDER BY i.created_at DESC, external_id LIMIT 1), c.id::text) AS "companyId"
     FROM activities a JOIN companies c ON c.id = a.company_id
     LEFT JOIN users u ON u.id = a.user_id
     WHERE a.organization_id = $1 AND c.deleted_at IS NULL AND a.removed_at IS NULL
       AND (a.type IN ('email', 'call', 'visit', 'dm', 'linkedin', 'talk', 'reply', 'meeting')
         OR a.type = 'status_change' AND a.details ->> 'to' IN ('won', 'not_a_fit'))
     ORDER BY a.occurred_at, a.created_at, a.id`,
    [organizationId],
  );
  return rows;
}
