/**
 * Brings the businesses and the work of an earlier Prospect Map into an organization. It adds what
 * is missing and never undoes a person's change, so it can run again.
 */
import type { Listing } from "../src/data/directory.ts";
import type { Question, Round, Stage } from "../src/data/model.ts";
import { type Database, type Db } from "./db.ts";
import { each, ensureCompanies, LISTING, saveListings } from "./directory.ts";
import { type Person, type Run, savePeople, saveRuns } from "./research.ts";
import { LIST_LIMIT, TOP_LIMIT } from "./schemas.ts";
import { statusOf } from "./stages.ts";

export type OldData = {
  listings: (Listing & { seenAt: string })[];
  runs: Run[];
  people: Person[];
  stages: { company: string; stage: Stage; next: string | null }[];
  answers: { company: string; question: Question; answer: string }[];
  notes: { company: string; text: string }[];
  rounds: Round[];
  lists: {
    name: string;
    isDaily: boolean;
    members: { company: string; top: boolean }[];
  }[];
};

/** Everything or nothing. A `once` name is remembered, for a caller that asks before it imports. */
export function bring(
  database: Database,
  organizationId: string,
  data: OldData,
  once?: string,
): Promise<{ added: number }> {
  return database.transaction(async (db) => {
    await saveListings(db, data.listings, true);
    // Every business that somebody read or picked. The others stay in the directory.
    const touched = new Set(
      [
        data.runs,
        data.people,
        data.stages,
        data.answers,
        data.notes,
        ...data.lists.map(({ members }) => members),
      ].flatMap((rows) => rows.map(({ company }) => company)),
    );
    const added = await ensureCompanies(
      db,
      organizationId,
      [...touched],
      "Added from Prospect Map",
    );
    await savePeople(db, organizationId, data.people);
    for (let start = 0; start < data.runs.length; start += 2000)
      await saveRuns(db, organizationId, data.runs.slice(start, start + 2000));
    await choices(db, organizationId, data);
    // What the engine learned about each area goes with the companies it read.
    await each(
      db,
      `at timestamptz, country text, region text, segment text, reason text,
       "isNewGround" boolean, sites integer, strong integer, people integer, picked integer,
       problem text`,
      data.rounds,
      `INSERT INTO growth_rounds (organization_id, finished_at, country, region, segment, reason,
         is_new_ground, sites, strong, people, picked, problem)
       SELECT $2, at, country, region, segment, reason, "isNewGround", sites, strong, people,
         picked, problem FROM $rows
       WHERE NOT EXISTS (SELECT 1 FROM growth_rounds g
         WHERE g.organization_id = $2 AND g.finished_at = rows.at)`,
      [organizationId],
    );
    if (once)
      await db.query(
        "INSERT INTO imports (organization_id, source) VALUES ($1, $2) ON CONFLICT DO NOTHING",
        [organizationId, once],
      );
    return { added };
  });
}

const JOIN = `JOIN company_identifiers i ON i.organization_id = $2
  AND i.source = '${LISTING}' AND i.external_id = rows.company`;

/** What a person decided: statuses, answers, notes and lists. */
async function choices(
  db: Db,
  organizationId: string,
  { stages, answers, notes, lists }: OldData,
): Promise<void> {
  const values = [organizationId];
  await each(
    db,
    "company text, status text, next date",
    stages.map(({ stage, ...row }) => ({ ...row, status: statusOf(stage) })),
    `INSERT INTO company_relationships (organization_id, company_id, kind, status, next_step_on)
     SELECT $2, i.company_id, 'prospect', status, next FROM $rows ${JOIN}
     WHERE NOT EXISTS (SELECT 1 FROM company_relationships r
       WHERE r.company_id = i.company_id AND r.kind = 'prospect')
     ON CONFLICT DO NOTHING`,
    values,
  );
  await each(
    db,
    "company text, question text, answer text",
    answers,
    `INSERT INTO facts (organization_id, company_id, kind, origin, content)
     SELECT $2, i.company_id, 'answer.' || question, 'user', answer FROM $rows ${JOIN}
     WHERE NOT EXISTS (SELECT 1 FROM facts f
       WHERE f.company_id = i.company_id AND f.kind = 'answer.' || question)`,
    values,
  );
  await each(
    db,
    "company text, text text",
    notes,
    `UPDATE companies c SET notes = rows.text FROM $rows ${JOIN}
     WHERE c.id = i.company_id AND c.notes IS NULL`,
    values,
  );
  await each(
    db,
    "name text, daily boolean",
    lists.map(({ name, isDaily }) => ({ name, daily: isDaily })),
    `INSERT INTO prospect_lists
       (organization_id, name, type, list_date, max_companies, max_top, created_at)
     SELECT $2, name, CASE WHEN daily THEN 'daily' ELSE 'custom' END,
       CASE WHEN daily THEN name::date END, CASE WHEN daily THEN ${LIST_LIMIT} END, ${TOP_LIMIT},
       now() + n * interval '1 microsecond'
     FROM $rows ON CONFLICT DO NOTHING`,
    values,
  );
  await addMembers(
    db,
    organizationId,
    lists.flatMap(({ name, members }) =>
      members.map((member) => ({ list: name, ...member })),
    ),
  );
}

async function addMembers(
  db: Db,
  organizationId: string,
  members: { list: string; company: string; top: boolean }[],
): Promise<void> {
  // Those that are there already are left out, since the limits are counted first.
  await each(
    db,
    "list text, company text, top boolean",
    members,
    `INSERT INTO prospect_list_entries
       (organization_id, prospect_list_id, company_id, is_top_10_selected, created_at)
     SELECT $2, l.id, i.company_id, top, now() + n * interval '1 microsecond'
     FROM $rows ${JOIN}
     JOIN prospect_lists l ON l.organization_id = $2 AND lower(l.name) = lower(rows.list)
     WHERE NOT EXISTS (SELECT 1 FROM prospect_list_entries e
       WHERE e.prospect_list_id = l.id AND e.company_id = i.company_id)
     ORDER BY n`,
    [organizationId],
  );
  // A business that somebody picked is a prospect. The others are just known.
  await each(
    db,
    "company text",
    members,
    `INSERT INTO company_relationships (organization_id, company_id, kind, status)
     SELECT DISTINCT $2::uuid, i.company_id, 'prospect', 'new' FROM $rows ${JOIN}
     WHERE NOT EXISTS (SELECT 1 FROM company_relationships r
       WHERE r.company_id = i.company_id AND r.kind = 'prospect')`,
    [organizationId],
  );
}
