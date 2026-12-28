/** Saves what was read. Used for one website, and for thousands at once by the import. */
import type { Evidence, Findings } from "../src/data/model.ts";
import type { Db } from "./db.ts";
import { each, LISTING } from "./directory.ts";

/** The two ways of reading a website. */
export const CHECK = "home-page-check";
export const FULL = "website-rules";
export type Method = typeof CHECK | typeof FULL;

export type Fact = {
  kind: string;
  content: string;
  url: string;
  stated?: string | null;
};
export type Run = {
  /** The listing's id. */
  company: string;
  method: Method;
  status: "done" | "unavailable";
  reason: string | null;
  at: string;
  details: {
    pages?: string[];
    movedTo?: string | null;
    namesCompany?: boolean;
  };
  facts: Fact[];
};
export type Person = {
  company: string;
  name: string;
  title: string | null;
  email: string | null;
  phone: string | null;
  source: string | null;
  at: string | null;
  edited: boolean;
  removed: boolean;
};

export const checkRun = (
  company: string,
  result: { evidence: Evidence[] } | { reason: string },
  at: string,
): Run =>
  "evidence" in result
    ? {
        company,
        method: CHECK,
        status: "done",
        reason: null,
        at,
        details: {},
        facts: result.evidence.map(({ kind, quote, url }) => ({
          kind,
          content: quote,
          url,
        })),
      }
    : unavailableRun(company, CHECK, result.reason, at);

export const unavailableRun = (
  company: string,
  method: Method,
  reason: string,
  at: string,
): Run => ({
  company,
  method,
  status: "unavailable",
  reason,
  at,
  details: {},
  facts: [],
});

export const fullRun = (
  company: string,
  found: Omit<Findings, "people" | "evidence">,
  at: string,
): Run => {
  const { pages, movedTo, namesCompany, about, emails, news, refusesEmail } =
    found;
  return {
    company,
    method: FULL,
    status: "done",
    reason: null,
    at,
    details: { pages, movedTo, namesCompany },
    facts: [
      ...(about
        ? [{ kind: "about", content: about.text, url: about.url }]
        : []),
      ...emails.map(({ address, url }) => ({
        kind: "email",
        content: address,
        url,
      })),
      ...news.map(({ title, url, date }) => ({
        kind: "news",
        content: title,
        url,
        stated: date,
      })),
      ...(refusesEmail
        ? [
            {
              kind: "refusesEmail",
              content: refusesEmail.text,
              url: refusesEmail.url,
            },
          ]
        : []),
    ],
  };
};

const JOIN = `JOIN company_identifiers i ON i.organization_id = $2
  AND i.source = '${LISTING}' AND i.external_id = rows.company`;

/** Adds runs with their facts. A run that is there already is left as it was. */
export async function saveRuns(
  db: Db,
  organizationId: string,
  runs: readonly Run[],
): Promise<void> {
  await each(
    db,
    `company text, method text, status text, reason text, at timestamptz, details jsonb,
     facts jsonb`,
    runs,
    `WITH read AS MATERIALIZED (SELECT rows.*, i.company_id FROM $rows ${JOIN}),
     added AS (
       INSERT INTO research_runs
         (organization_id, company_id, method, status, reason, finished_at, details)
       SELECT $2, company_id, method, status, reason, at, details FROM read
       ON CONFLICT DO NOTHING RETURNING *),
     noted AS (
       INSERT INTO activities (organization_id, company_id, type, summary, occurred_at)
       SELECT $2, company_id, 'research_run',
         CASE WHEN status = 'unavailable' THEN 'Website could not be read: ' || reason
           WHEN method = '${CHECK}' THEN 'Home page read for fit'
           ELSE 'Website read for contacts and news' END,
         finished_at
       FROM added)
     INSERT INTO facts (organization_id, company_id, research_run_id, kind, origin, content,
       source_url, stated_on, created_at)
     -- The order on the page is kept in the time.
     SELECT $2, a.company_id, a.id, f.kind, 'source', f.content, f.url, f.stated,
       now() + f.n * interval '1 microsecond'
     FROM added a JOIN read r ON r.company_id = a.company_id AND r.method = a.method
       AND r.at = a.finished_at
     CROSS JOIN LATERAL ROWS FROM (jsonb_to_recordset(r.facts)
       AS (kind text, content text, url text, stated date)) WITH ORDINALITY
       AS f (kind, content, url, stated, n)`,
    [organizationId],
  );
  await suppressRefusals(
    db,
    organizationId,
    runs.flatMap(({ company, facts }) =>
      facts
        .filter(({ kind }) => kind === "refusesEmail")
        .map(({ content, url }) => ({
          company,
          proof: `“${content}” ${url}`,
          emails: facts
            .filter(({ kind }) => kind === "email")
            .map(({ content }) => content),
        })),
    ),
  );
}

/** A site that refuses marketing email speaks for every address of the company. */
async function suppressRefusals(
  db: Db,
  organizationId: string,
  refusals: { company: string; proof: string; emails: string[] }[],
): Promise<void> {
  if (!refusals.length) return;
  await each(
    db,
    "company text, proof text, emails jsonb",
    refusals,
    `INSERT INTO email_suppressions (organization_id, email, reason, evidence)
     SELECT DISTINCT ON (address) $2, address, 'refused', proof
     FROM $rows ${JOIN}
     CROSS JOIN LATERAL (
       SELECT lower(value) AS address FROM jsonb_array_elements_text(rows.emails)
       UNION SELECT lower(email) FROM companies WHERE id = i.company_id
       UNION SELECT email FROM contacts WHERE company_id = i.company_id) a
     WHERE address IS NOT NULL ORDER BY address ON CONFLICT DO NOTHING`,
    [organizationId],
  );
}

/**
 * Adds people. What a user changed or removed stays that way, and so does somebody who asked not
 * to get email. A published address is recorded as that, and not as permission.
 */
export async function savePeople(
  db: Db,
  organizationId: string,
  people: readonly Person[],
): Promise<void> {
  if (!people.length) return;
  const changing = [
    "title",
    "email",
    "phone",
    "source",
    "collected_at",
    "casl_basis",
    "casl_evidence_url",
    "is_edited",
    "deleted_at",
  ];
  await each(
    db,
    `company text, name text, title text, email text, phone text, source text, at timestamptz,
     edited boolean, removed boolean`,
    people,
    `INSERT INTO contacts AS c (organization_id, company_id, name, title, email, phone, source,
       collected_at, casl_basis, casl_evidence_url, is_edited, deleted_at, created_at)
     SELECT DISTINCT ON (i.company_id, lower(rows.name)) $2, i.company_id, rows.name, rows.title,
       lower(rows.email), rows.phone, coalesce(rows.source, 'Added by hand'),
       CASE WHEN rows.source IS NOT NULL THEN rows.at END,
       CASE WHEN rows.email IS NOT NULL AND rows.source IS NOT NULL
         THEN 'published_address_unverified' ELSE 'none_recorded' END::casl_basis,
       CASE WHEN rows.email IS NOT NULL THEN rows.source END,
       rows.edited, CASE WHEN rows.removed THEN now() END, now() + rows.n * interval '1 microsecond'
     FROM $rows ${JOIN}
     ORDER BY i.company_id, lower(rows.name), rows.edited DESC, rows.n
     ON CONFLICT (company_id, lower(name)) DO UPDATE SET
       ${changing.map((column) => `${column} = excluded.${column}`).join(", ")}
     WHERE NOT c.is_edited AND c.deleted_at IS NULL AND NOT c.suppressed
       AND c.unsubscribed_at IS NULL`,
    [organizationId],
  );
}
