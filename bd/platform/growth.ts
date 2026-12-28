/** Shows how full the database is, for each organization. */
import type { Database } from "./db.ts";

const TABLES = {
  companies: "deleted_at IS NULL",
  contacts: "deleted_at IS NULL",
  company_relationships: "ended_on IS NULL",
  research_runs: "status = 'done'",
  facts: "true",
  prospect_lists: "true",
  activities: "true",
  email_suppressions: "true",
};
export async function growth(database: Database): Promise<void> {
  const { rows } = await database.query<Record<string, string | number>>(
    `SELECT o.name, ${Object.entries(TABLES)
      .map(
        ([table, where]) =>
          `(SELECT count(*)::int FROM ${table} t WHERE t.organization_id = o.id AND ${where}) AS ${table}`,
      )
      .join(", ")} FROM organizations o ORDER BY o.created_at`,
  );
  for (const { name, ...counts } of rows) {
    console.log(`\n${name}`);
    console.table(counts);
  }
  const days = await database.query(
    `SELECT o.name AS organization, c.created_at::date AS day, count(*)::int AS "companies added"
     FROM companies c JOIN organizations o ON o.id = c.organization_id
     GROUP BY o.name, day ORDER BY day, o.name`,
  );
  console.table(days.rows);
}
