/** Articles that name our companies, and how far each source was read. */
import type { Db } from "./db.ts";
import { each, LISTING } from "./directory.ts";
import type { Session } from "./session.ts";

export type SavedArticle = {
  id: string;
  companyId: string;
  company: string;
  url: string;
  title: string;
  publisher: string;
  excerpt: string;
  publishedOn: string | null;
  seenOn: string;
  topic: string;
  matchedBy: string;
};
export type NewArticle = Omit<SavedArticle, "id" | "company">;

/** Adds what is new and returns how many that were. Companies go by the map's id. */
export async function saveArticles(
  db: Db,
  { organizationId }: Session,
  articles: readonly NewArticle[],
): Promise<number> {
  const count = async () =>
    (
      await db.query<{ n: number }>(
        "SELECT count(*)::int AS n FROM news_articles WHERE organization_id = $1",
        [organizationId],
      )
    ).rows[0].n;
  const before = await count();
  await each(
    db,
    `"companyId" text, url text, title text, publisher text, excerpt text, "publishedOn" date,
     "seenOn" date, topic text, "matchedBy" text`,
    articles,
    `INSERT INTO news_articles (organization_id, company_id, url, title, publisher, excerpt,
       published_on, seen_on, topic, matched_by)
     SELECT $2, i.company_id, url, title, publisher, rows.excerpt, "publishedOn", "seenOn", topic,
       "matchedBy"
     FROM $rows JOIN company_identifiers i ON i.organization_id = $2
       AND i.source = '${LISTING}' AND i.external_id = rows."companyId"
     ON CONFLICT DO NOTHING`,
    [organizationId],
  );
  return (await count()) - before;
}

/** Newest first, without the ones that a person said are somebody else. */
export async function latestArticles(
  db: Db,
  { organizationId }: Session,
  limit: number,
): Promise<SavedArticle[]> {
  const { rows } = await db.query<SavedArticle>(
    `SELECT n.id, c.name AS company, n.url, n.title, n.publisher, n.excerpt,
       n.published_on::text AS "publishedOn", n.seen_on::text AS "seenOn", n.topic,
       n.matched_by AS "matchedBy",
       (SELECT external_id FROM company_identifiers i WHERE i.company_id = c.id
         AND i.source = '${LISTING}' ORDER BY i.created_at DESC, external_id LIMIT 1) AS "companyId"
     FROM news_articles n JOIN companies c ON c.id = n.company_id
     WHERE n.organization_id = $1 AND NOT n.is_wrong AND c.deleted_at IS NULL
     ORDER BY coalesce(n.published_on, n.seen_on) DESC, n.created_at DESC, n.id LIMIT $2`,
    [organizationId, limit],
  );
  return rows;
}

export async function markWrong(
  db: Db,
  { organizationId }: Session,
  id: string,
): Promise<void> {
  await db.query(
    "UPDATE news_articles SET is_wrong = true WHERE organization_id = $1 AND id::text = $2",
    [organizationId, id],
  );
}

export type SourceState = {
  name: string;
  readAt: string;
  readUntil: string | null;
  articles: number;
  problem: string | null;
};

export async function sourceStates(
  db: Db,
  { organizationId }: Session,
): Promise<SourceState[]> {
  const { rows } = await db.query<SourceState>(
    `SELECT name, read_at AS "readAt", read_until AS "readUntil", articles, problem
     FROM news_sources WHERE organization_id = $1 ORDER BY name`,
    [organizationId],
  );
  return rows;
}

export async function saveSource(
  db: Db,
  { organizationId }: Session,
  { name, readAt, readUntil, articles, problem }: SourceState,
): Promise<void> {
  await db.query(
    `INSERT INTO news_sources (organization_id, name, read_at, read_until, articles, problem)
     VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (organization_id, name) DO UPDATE SET
       read_at = excluded.read_at, articles = excluded.articles, problem = excluded.problem,
       -- After a failure it goes on from where it was.
       read_until = coalesce(excluded.read_until, news_sources.read_until)`,
    [organizationId, name, readAt, readUntil, articles, problem],
  );
}

export type Reading = {
  companyId: string;
  company: string;
  website: string | null;
  at: string;
  /** Its whole site, or only the home page for a score. */
  isFull: boolean;
  /** Why it could not be read, or null. */
  problem: string | null;
  pages: number | null;
  emails: number | null;
  people: number;
};

/** The websites that were read last. */
export async function latestReadings(
  db: Db,
  { organizationId }: Session,
  full: string,
  limit: number,
): Promise<Reading[]> {
  const { rows } = await db.query<Reading>(
    `SELECT c.name AS company, c.website, r.finished_at AS at, r.method = $2 AS "isFull",
       CASE WHEN r.status <> 'done' THEN coalesce(r.reason, 'It could not be read') END AS problem,
       CASE WHEN r.method = $2 THEN jsonb_array_length(coalesce(r.details -> 'pages', '[]')) END AS pages,
       CASE WHEN r.method = $2 THEN
         (SELECT count(*)::int FROM facts f WHERE f.research_run_id = r.id AND f.kind = 'email') END AS emails,
       (SELECT count(*)::int FROM contacts p WHERE p.company_id = c.id AND p.deleted_at IS NULL) AS people,
       coalesce((SELECT external_id FROM company_identifiers i WHERE i.company_id = c.id
         AND i.source = '${LISTING}' ORDER BY i.created_at DESC, external_id LIMIT 1), c.id::text) AS "companyId"
     FROM (SELECT * FROM research_runs WHERE organization_id = $1
       ORDER BY finished_at DESC LIMIT $3) r JOIN companies c ON c.id = r.company_id
     ORDER BY r.finished_at DESC, c.name`,
    [organizationId, full, limit],
  );
  return rows;
}
