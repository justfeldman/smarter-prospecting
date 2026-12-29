import type { OutreachEvent } from "../../src/features/news/edition.ts";
import { demo } from "../demo-data.ts";
import { local } from "../store.ts";

/** The outreach that was logged on this page. It cannot read the news. */
export async function readLog() {
  const { db } = local() as unknown as {
    db: import("node:sqlite").DatabaseSync;
  };
  const events = db
    .prepare(
      `SELECT * FROM (
         SELECT company_id AS companyId, at, kind, text FROM outreach
         UNION ALL SELECT company_id, changed_at, iif(stage = 'client', 'client', 'no'), ''
         FROM pipeline WHERE stage IN ('client', 'notFit')) e
       JOIN (SELECT id, name AS company, city FROM companies) c ON c.id = e.companyId
       ORDER BY at`,
    )
    .all() as unknown as OutreachEvent[];
  return { events, articles: demo.article ? [demo.article] : [] };
}
