/**
 * Everything the pages read and write, in the platform's PostgreSQL database. Companies go by the
 * id that the map gives them; the database has an id of its own, which stays in here.
 */
import { record } from "../../platform/activities.ts";
import { setRelationship } from "../../platform/companies.ts";
import type { Database, Db } from "../../platform/db.ts";
import {
  ensureCompanies,
  isUuid,
  LISTING,
  saveListings,
} from "../../platform/directory.ts";
import { notFound } from "../../platform/errors.ts";
import {
  CHECK,
  checkRun,
  FULL,
  fullRun,
  type Method,
  savePeople,
  saveRuns,
  unavailableRun,
} from "../../platform/research.ts";
import type { Session } from "../../platform/session.ts";
import { stageOf, statusOf } from "../../platform/stages.ts";
import {
  compareFit,
  QUESTIONS,
  scoreFit,
  seenIn,
} from "../features/fit/score.ts";
import {
  countTouch,
  NO_TOUCHES,
  OUTREACH,
  stageAfter,
  type Touches,
} from "../features/outreach/plan.ts";
import type { Reason } from "../features/outreach/templates.ts";
import { STAGES } from "../features/pipeline/stages.ts";
import { type Country, openOrder } from "../lib/countries.ts";
import { SEGMENTS } from "../lib/segments.ts";
import type { Listing } from "./directory.ts";
import {
  type Answers,
  type Check,
  type Company,
  type CompanyRecord,
  type Contact,
  DAILY_TARGET,
  ROUNDS_PER_DAY,
  type Evidence,
  type EvidenceKind,
  type Findings,
  type Growth,
  type Region,
  type Round,
  type Touch,
  type FitSummary,
  type HistoryItem,
  type OutreachItem,
  type OutreachKind,
  type Pipeline,
  type InstagramAccount,
  type InstagramReview,
  type LinkedInMessage,
  type Member,
  type Question,
  type RecordSummary,
  type Research,
  type SavedList,
  type Sender,
  type Stage,
  TOP_TARGET,
} from "./model.ts";
import { VERDICTS } from "../features/instagram/queue.ts";
import { LINKEDIN_STATUS } from "../features/linkedin/write.ts";
import { canDecide, readable, seniority } from "./seniority.ts";

const HISTORY = 20;
const INSTAGRAM = "review.instagram";
const LINKEDIN = "message.linkedin";

/** A company we do something with. A prospect that became a client has no open prospect status. */
const IN_PLAY = `r.ended_on IS NULL
  AND (r.kind = 'client' OR r.kind = 'prospect' AND r.status <> 'new')`;
/** The open relationship with a company, also when nobody has judged it yet. */
const ON_THE_BOOKS = "r.ended_on IS NULL AND r.kind IN ('client', 'prospect')";
/** What passes between a company and us, as the database calls it. */
const OUTREACH_TYPES =
  "'email', 'call', 'visit', 'dm', 'linkedin', 'talk', 'reply', 'meeting'";
/** Our companies with the id that the map knows them by. $1 is the organization. */
const COMPANIES = `(SELECT c.*, coalesce(i.external_id, c.id::text) AS map_id
  FROM companies c LEFT JOIN LATERAL (
    SELECT external_id FROM company_identifiers
    WHERE company_id = c.id AND source = '${LISTING}'
    ORDER BY created_at DESC, external_id LIMIT 1) i ON true
  WHERE c.organization_id = $1 AND c.deleted_at IS NULL)`;

const COMPANY = `name, country, segment, activity, coalesce(locations, 1) AS locations, phone, website,
  email, coalesce(address, '') AS address, city, province, coalesce(longitude, 0) AS lng,
  coalesce(latitude, 0) AS lat`;

/** The latest reading of each company by one method, which is $2. */
const LATEST = `(SELECT DISTINCT ON (company_id) * FROM research_runs
  WHERE organization_id = $1 AND method = $2 ORDER BY company_id, finished_at DESC)`;

/** The directory is large and changes once a month, so it is read from the database once. */
const directories = new WeakMap<
  Database,
  Map<Country, { at: string; all: Company[] }>
>();

export class Store {
  private readonly db: Database;
  private readonly session: Session;

  constructor(db: Database, session: Session) {
    this.db = db;
    this.session = session;
  }

  /** Whose work this is. Mailboxes and keys belong to a user. */
  get userId(): string {
    return this.session.userId;
  }

  private get organization() {
    return this.session.organizationId;
  }

  private async rows<T>(sql: string, ...values: unknown[]): Promise<T[]> {
    return (await this.db.query<T>(sql, [this.organization, ...values])).rows;
  }

  /** Rows by the id in their `key` column. */
  private async byKey<T>(sql: string, ...values: unknown[]) {
    const rows = await this.rows<T & { key: string }>(sql, ...values);
    return new Map(rows.map((row) => [row.key, row]));
  }

  /** When a country's directory was last read, or null before the first time. */
  async readAt(country: Country = "CA"): Promise<string | null> {
    const { rows } = await this.db.query<{ at: string | null }>(
      `SELECT nullif(max(seen_at), '1970-01-01T00:00:00Z') AS at
       FROM directory_listings WHERE country = $1`,
      [country],
    );
    return rows[0].at;
  }

  async replaceDirectory(
    listings: readonly Listing[],
    now: Date,
  ): Promise<void> {
    const seenAt = now.toISOString();
    directories.delete(this.db);
    await this.db.transaction((db) =>
      saveListings(
        db,
        listings.map((listing) => ({ ...listing, seenAt })),
      ),
    );
    await this.takeStock();
  }

  /** Counts what is in the tables, which keeps large questions fast. */
  async takeStock(): Promise<void> {
    await this.db.query("ANALYZE");
  }

  /** Businesses in the latest reading of a country's directory. */
  async companies(country: Country = "CA"): Promise<Company[]> {
    const at = (await this.readAt(country)) ?? "";
    const saved = directories.get(this.db) ?? new Map();
    const known = saved.get(country);
    if (known?.at === at) return known.all;
    const { rows } = await this.db.query<Company>(
      `WITH l AS (SELECT *, CASE WHEN $2 THEN coalesce(province, '') END AS part
         FROM directory_listings WHERE country = $1)
       SELECT id, ${COMPANY} FROM l
       JOIN (SELECT part, max(seen_at) AS at FROM l GROUP BY part) latest
         ON latest.part IS NOT DISTINCT FROM l.part AND latest.at = l.seen_at
       ORDER BY created_at, id`,
      // A country that is opened region by region has a reading for each.
      [country, openOrder(country).length > 0],
    );
    directories.set(this.db, saved.set(country, { at, all: rows }));
    return rows;
  }

  async lists(): Promise<SavedList[]> {
    return this.rows<SavedList>(
      `SELECT l.id, l.name, l.type = 'daily' AS "isDaily", count(c.id)::int AS count
       FROM prospect_lists l
       LEFT JOIN prospect_list_entries e ON e.prospect_list_id = l.id AND e.deleted_at IS NULL
       LEFT JOIN companies c ON c.id = e.company_id AND c.deleted_at IS NULL
       WHERE l.organization_id = $1 GROUP BY l.id ORDER BY l.created_at DESC, l.id`,
    );
  }

  async list(
    id: string,
  ): Promise<{ list: SavedList; companies: Company[] } | null> {
    const list = (await this.lists()).find((item) => item.id === id);
    if (!list) return null;
    const companies = await this.rows<Company>(
      `SELECT c.map_id AS id, ${COMPANY}
       FROM prospect_list_entries e JOIN ${COMPANIES} c ON c.id = e.company_id
       WHERE e.prospect_list_id = $2 AND e.deleted_at IS NULL
       ORDER BY e.created_at, lower(c.name)`,
      id,
    );
    return { list, companies: companies.map(toCompany) };
  }

  /** The lists each saved company is in. */
  async memberships(): Promise<Record<string, string[]>> {
    const rows = await this.rows<{ id: string; lists: string[] }>(
      `SELECT c.map_id AS id, array_agg(e.prospect_list_id::text ORDER BY e.created_at) AS lists
       FROM prospect_list_entries e JOIN ${COMPANIES} c ON c.id = e.company_id
       WHERE e.organization_id = $1 AND e.deleted_at IS NULL GROUP BY c.map_id`,
    );
    return Object.fromEntries(rows.map(({ id, lists }) => [id, lists]));
  }

  /** One company of ours, or a business that is only in the directory. */
  async company(id: string): Promise<Company | null> {
    const companyId = await this.find(this.db, id);
    const [row] = companyId
      ? await this.rows<Company>(
          `SELECT c.map_id AS id, ${COMPANY} FROM ${COMPANIES} c WHERE c.id = $2`,
          companyId,
        )
      : (
          await this.db.query<Company>(
            `SELECT id, ${COMPANY} FROM directory_listings WHERE id = $1`,
            [id],
          )
        ).rows;
    return row ? toCompany(row) : null;
  }

  /** The names of these companies, by id. */
  async names(ids: readonly string[]): Promise<Record<string, string>> {
    const rows = await this.rows<{ id: string; name: string }>(
      `SELECT c.map_id AS id, c.name FROM ${COMPANIES} c WHERE c.map_id = ANY($2::text[])`,
      ids,
    );
    return Object.fromEntries(rows.map(({ id, name }) => [id, name]));
  }

  async record(id: string): Promise<CompanyRecord | null> {
    const company = await this.company(id);
    if (!company) return null;
    const companyId = await this.find(this.db, id);
    const lists = await this.lists();
    if (!companyId)
      return {
        company,
        research: null,
        check: null,
        answers: {},
        instagram: null,
        linkedin: null,
        pipeline: null,
        contacts: [],
        notes: "",
        outreach: [],
        sender: await this.sender(),
        lists,
        memberOf: [],
        history: [],
        ownerId: null,
        members: await this.members(),
      };
    const [own] = await this.rows<{
      notes: string | null;
      answers: Answers | null;
      status: string | null;
      next: string | null;
      owner: string | null;
      lists: string[];
    }>(
      `SELECT c.notes,
         (SELECT jsonb_object_agg(substr(kind, 8), content) FROM facts
          WHERE company_id = c.id AND kind LIKE 'answer.%') AS answers,
         r.status, r.next_step_on AS next, (SELECT r.owner_id FROM company_relationships r
          WHERE r.company_id = c.id AND r.owner_id IS NOT NULL AND ${ON_THE_BOOKS} LIMIT 1) AS owner,
         ARRAY(SELECT prospect_list_id::text FROM prospect_list_entries
          WHERE company_id = c.id AND deleted_at IS NULL) AS lists
       FROM companies c LEFT JOIN company_relationships r ON r.company_id = c.id AND ${IN_PLAY}
       WHERE c.organization_id = $1 AND c.id = $2`,
      companyId,
    );
    const stage = own.status && stageOf(own.status);
    return {
      company,
      research: await this.research(companyId),
      check: await this.check(companyId),
      answers: own.answers ?? {},
      instagram: (await this.instagramReviews(companyId))[company.id] ?? null,
      linkedin: (await this.linkedIn(companyId))[company.id] ?? null,
      pipeline: stage
        ? {
            stage,
            followUp: own.next,
            ...((await this.touches(companyId)).get(companyId) ?? NO_TOUCHES),
          }
        : null,
      outreach: await this.outreach(companyId),
      sender: await this.sender(),
      contacts: await this.contactsOf(companyId),
      notes: own.notes ?? "",
      lists,
      memberOf: own.lists,
      history: await this.history(companyId),
      ownerId: own.owner,
      members: await this.members(),
    };
  }

  private async history(companyId: string): Promise<HistoryItem[]> {
    const rows = await this.rows<
      HistoryItem & { type: string; to: string | null }
    >(
      `SELECT occurred_at AS at, type, summary AS text, details ->> 'to' AS to,
         user_id IS NOT NULL AS "byUser",
         (SELECT name FROM users WHERE id = user_id AND user_id <> $3) AS "by"
       FROM activities WHERE organization_id = $1 AND company_id = $2 AND removed_at IS NULL
       ORDER BY occurred_at DESC, created_at DESC LIMIT ${HISTORY}`,
      companyId,
      this.userId,
    );
    return rows.map(({ at, type, text, to, byUser, by }) => {
      const stage = to && stageOf(to);
      return {
        at,
        byUser,
        by,
        text:
          type !== "status_change" || !to
            ? text
            : to === "new"
              ? "Became a prospect without a status"
              : `Status: ${stage && statusOf(stage) === to ? STAGES[stage].label : to}`,
      };
    });
  }

  /** The latest reading by one method, with what it found in the order of the page. */
  private async reading(companyId: string, method: Method) {
    const waiting = await this.rows(
      `SELECT 1 FROM research_queue
       WHERE organization_id = $1 AND company_id = $2 AND method = $3`,
      companyId,
      method,
    );
    if (waiting.length) return { status: "queued" } as const;
    const [run] = await this.rows<{
      id: string;
      status: string;
      reason: string;
      at: string;
      details: Pick<Findings, "pages" | "movedTo" | "namesCompany">;
    }>(
      `SELECT id, status, reason, finished_at AS at, details FROM research_runs
       WHERE organization_id = $1 AND company_id = $2 AND method = $3
       ORDER BY finished_at DESC LIMIT 1`,
      companyId,
      method,
    );
    if (!run) return null;
    const { at, reason, details } = run;
    if (run.status === "unavailable")
      return { status: "unavailable", at, reason } as const;
    const facts = await this.rows<{
      kind: string;
      content: string;
      url: string;
      stated: string;
    }>(
      `SELECT kind, content, source_url AS url, stated_on AS stated FROM facts
       WHERE organization_id = $1 AND research_run_id = $2 ORDER BY created_at, id`,
      run.id,
    );
    return { status: "done", at, details, facts } as const;
  }

  private async check(companyId: string): Promise<Check | null> {
    const run = await this.reading(companyId, CHECK);
    if (run?.status !== "done") return run;
    return {
      status: "done",
      at: run.at,
      evidence: run.facts.map(({ kind, content, url }) => ({
        kind: kind as EvidenceKind,
        quote: content,
        url,
      })),
    };
  }

  private async research(companyId: string): Promise<Research | null> {
    const run = await this.reading(companyId, FULL);
    if (run?.status !== "done") return run;
    const of = (kind: string) => run.facts.filter((fact) => fact.kind === kind);
    const quote = (kind: string) => {
      const [fact] = of(kind);
      return fact ? { text: fact.content, url: fact.url } : null;
    };
    const { pages = [], movedTo = null, namesCompany = true } = run.details;
    return {
      status: "done",
      at: run.at,
      findings: {
        pages,
        movedTo,
        namesCompany,
        about: quote("about"),
        emails: of("email").map(({ content, url }) => ({
          address: content,
          url,
        })),
        news: of("news").map(({ content, url, stated }) => ({
          title: content,
          url,
          date: stated,
        })),
        refusesEmail: quote("refusesEmail"),
      },
    };
  }

  /** Everyone we know at any company, most senior first. */
  contacts(): Promise<Contact[]> {
    return this.contactsOf(null);
  }

  private async contactsOf(companyId: string | null): Promise<Contact[]> {
    const rows = await this.rows<Contact>(
      `SELECT p.id, c.map_id AS "companyId", p.name, p.title, p.email, p.phone,
         CASE WHEN p.source ~ '^https?://' THEN p.source END AS "sourceUrl",
         p.is_edited AS "isEdited",
         p.suppressed OR p.unsubscribed_at IS NOT NULL OR s.email IS NOT NULL AS "doNotEmail"
       FROM contacts p JOIN ${COMPANIES} c ON c.id = p.company_id
       LEFT JOIN email_suppressions s ON s.organization_id = $1 AND s.email = p.email
       WHERE p.deleted_at IS NULL AND p.company_id = coalesce($2::uuid, p.company_id)
       ORDER BY p.created_at, p.id`,
      companyId,
    );
    for (const row of rows) row.title = readable(row.title);
    return rows.sort((a, b) => seniority(a.title) - seniority(b.title));
  }

  /** For companies that have been researched or have a contact. */
  async summaries(): Promise<Record<string, RecordSummary>> {
    const result: Record<string, RecordSummary> = {};
    const rows = await this.rows<{
      id: string;
      status: Research["status"];
      refuses: boolean;
    }>(
      `SELECT c.map_id AS id, CASE WHEN q.company_id IS NULL THEN r.status ELSE 'queued' END
           AS status,
         EXISTS (SELECT 1 FROM facts f
           WHERE f.research_run_id = r.id AND f.kind = 'refusesEmail') AS refuses
       FROM ${COMPANIES} c LEFT JOIN ${LATEST} r ON r.company_id = c.id
       LEFT JOIN research_queue q ON q.company_id = c.id AND q.method = $2
       WHERE r.id IS NOT NULL OR q.company_id IS NOT NULL`,
      FULL,
    );
    for (const { id, status, refuses } of rows)
      result[id] = {
        status,
        lead: null,
        hasDecisionMaker: false,
        refusesEmail: refuses,
      };
    for (const contact of await this.contacts()) {
      const summary = (result[contact.companyId] ??= {
        status: null,
        lead: null,
        hasDecisionMaker: false,
        refusesEmail: false,
      });
      summary.lead ??= contact;
      if (canDecide(contact.title)) summary.hasDecisionMaker = true;
    }
    return result;
  }

  /** Puts companies in the queue. Returns how many joined it. */
  queueResearch(ids: readonly string[], again = false): Promise<number> {
    return this.queue(
      ids,
      FULL,
      again
        ? "true"
        : `NOT EXISTS (SELECT 1 FROM research_runs r
             WHERE r.company_id = i.company_id AND r.method = $3)`,
    );
  }

  /** Puts companies that have not been checked, or could not be read, in the queue. */
  queueChecks(ids: readonly string[]): Promise<number> {
    return this.queue(
      ids,
      CHECK,
      `'done' IS DISTINCT FROM (SELECT r.status FROM research_runs r
         WHERE r.company_id = i.company_id AND r.method = $3
         ORDER BY r.finished_at DESC LIMIT 1)`,
    );
  }

  private queue(ids: readonly string[], method: Method, where: string) {
    return this.db.transaction(async (db) => {
      await this.ensure(db, ids, "Added to read its website");
      const { rowCount } = await db.query(
        `INSERT INTO research_queue (organization_id, company_id, method, created_at)
         SELECT $1, i.company_id, $3, now() + min(t.n) * interval '1 microsecond'
         FROM unnest($2::text[]) WITH ORDINALITY AS t (id, n)
         JOIN company_identifiers i ON i.organization_id = $1 AND i.source = '${LISTING}'
           AND i.external_id = t.id
         WHERE ${where} GROUP BY i.company_id ON CONFLICT DO NOTHING`,
        [this.organization, ids, method],
      );
      return rowCount;
    });
  }

  /** The company that has waited longest, apart from these. */
  async nextInQueue(
    method: Method,
    taken: readonly string[] = [],
  ): Promise<Company | null> {
    const [row] = await this.rows<Company>(
      `SELECT c.map_id AS id, ${COMPANY}
       FROM research_queue q JOIN ${COMPANIES} c ON c.id = q.company_id
       WHERE q.method = $2 AND NOT c.map_id = ANY($3::text[]) ORDER BY q.created_at LIMIT 1`,
      method,
      taken,
    );
    return row ? toCompany(row) : null;
  }

  private leaveQueue(db: Db, companyId: string, method: Method) {
    return db.query(
      `DELETE FROM research_queue
       WHERE organization_id = $1 AND company_id = $2 AND method = $3`,
      [this.organization, companyId, method],
    );
  }

  saveCheck(
    id: string,
    result: { evidence: Evidence[] } | { reason: string },
    now: Date,
  ): Promise<void> {
    return this.change(id, async (db, companyId) => {
      await saveRuns(db, this.organization, [
        checkRun(id, result, now.toISOString()),
      ]);
      await this.leaveQueue(db, companyId, CHECK);
    });
  }

  saveFindings(
    id: string,
    { people, evidence, ...rest }: Findings,
    now: Date,
  ): Promise<void> {
    const at = now.toISOString();
    return this.change(id, async (db, companyId) => {
      // People the site no longer names have probably left. Somebody who said no stays on record.
      await db.query(
        `DELETE FROM contacts p WHERE organization_id = $1 AND company_id = $2
           AND NOT is_edited AND deleted_at IS NULL AND NOT suppressed
           AND unsubscribed_at IS NULL AND NOT lower(name) = ANY($3::text[])
           AND NOT EXISTS (SELECT 1 FROM activities a WHERE a.contact_id = p.id)`,
        [
          this.organization,
          companyId,
          people.map(({ name }) => name.toLowerCase()),
        ],
      );
      await savePeople(
        db,
        this.organization,
        people.map(({ name, title, email, url }) => ({
          company: id,
          name,
          title,
          email,
          phone: null,
          source: url,
          at,
          edited: false,
          removed: false,
        })),
      );
      await saveRuns(db, this.organization, [
        fullRun(id, rest, at),
        checkRun(id, { evidence }, at),
      ]);
      await this.leaveQueue(db, companyId, FULL);
      await this.leaveQueue(db, companyId, CHECK);
    });
  }

  /** Earlier contacts stay: failing to read a site says nothing about them. */
  saveUnavailable(id: string, reason: string, now: Date): Promise<void> {
    const at = now.toISOString();
    return this.change(id, async (db, companyId) => {
      const { rows } = await db.query<{ status: string }>(
        `SELECT status FROM research_runs WHERE organization_id = $1 AND company_id = $2
           AND method = $3 ORDER BY finished_at DESC LIMIT 1`,
        [this.organization, companyId, CHECK],
      );
      const runs = [unavailableRun(id, FULL, reason, at)];
      // A check that worked earlier still counts.
      if (rows[0]?.status !== "done") runs.push(checkRun(id, { reason }, at));
      await saveRuns(db, this.organization, runs);
      await this.leaveQueue(db, companyId, FULL);
    });
  }

  /** The accounts that companies' websites link to, from the latest reading of each. */
  instagramAccounts(): Promise<InstagramAccount[]> {
    return this.rows<InstagramAccount>(
      `SELECT DISTINCT ON (c.id) c.map_id AS "companyId", c.country, f.content AS account
       FROM ${LATEST} r
       JOIN facts f ON f.research_run_id = r.id AND f.kind = 'instagram'
       JOIN ${COMPANIES} c ON c.id = r.company_id
       ORDER BY c.id, f.id`,
      CHECK,
    );
  }

  /** What a person wrote down about companies under one name, by company, or only for one. */
  private async written<T>(
    kind: string,
    companyId?: string,
  ): Promise<Record<string, T>> {
    const rows = await this.rows<{ id: string; content: string }>(
      `SELECT c.map_id AS id, f.content FROM facts f JOIN ${COMPANIES} c ON c.id = f.company_id
       WHERE f.organization_id = $1 AND f.kind = $2
         AND ($3::uuid IS NULL OR f.company_id = $3)`,
      kind,
      companyId ?? null,
    );
    return Object.fromEntries(
      rows.map(({ id, content }) => [id, JSON.parse(content)]),
    );
  }

  /** Replaces it, or takes it away when there is nothing. */
  private write(
    id: string,
    kind: string,
    content: object | null,
    summary: string,
  ): Promise<void> {
    return this.change(id, async (db, companyId) => {
      await db.query(
        "DELETE FROM facts WHERE organization_id = $1 AND company_id = $2 AND kind = $3",
        [this.organization, companyId, kind],
      );
      if (content)
        await db.query(
          `INSERT INTO facts (organization_id, company_id, kind, origin, content)
           VALUES ($1, $2, $3, 'user', $4)`,
          [this.organization, companyId, kind, JSON.stringify(content)],
        );
      await record(db, this.session, companyId, "change", summary);
    });
  }

  /** What people saw on the accounts, by company, or only for one. */
  instagramReviews(
    companyId?: string,
  ): Promise<Record<string, InstagramReview>> {
    return this.written(INSTAGRAM, companyId);
  }

  saveInstagram(id: string, review: InstagramReview): Promise<void> {
    return this.write(
      id,
      INSTAGRAM,
      review,
      review.verdict
        ? `Instagram @${review.account} checked: ${VERDICTS[review.verdict]}`
        : `Instagram @${review.account} waits to be checked`,
    );
  }

  /** The LinkedIn message for each company that has one, or only for one company. */
  linkedIn(companyId?: string): Promise<Record<string, LinkedInMessage>> {
    return this.written(LINKEDIN, companyId);
  }

  saveLinkedIn(id: string, message: LinkedInMessage | null): Promise<void> {
    return this.write(
      id,
      LINKEDIN,
      message,
      message
        ? `LinkedIn, ${message.person}: ${LINKEDIN_STATUS[message.status]}`
        : "LinkedIn message removed",
    );
  }

  /** Null takes the answer back. */
  saveAnswer(
    id: string,
    question: Question,
    answer: "yes" | "no" | null,
  ): Promise<void> {
    return this.change(id, async (db, companyId) => {
      const kind = `answer.${question}`;
      await db.query(
        "DELETE FROM facts WHERE organization_id = $1 AND company_id = $2 AND kind = $3",
        [this.organization, companyId, kind],
      );
      if (answer)
        await db.query(
          `INSERT INTO facts (organization_id, company_id, kind, origin, content)
           VALUES ($1, $2, $3, 'user', $4)`,
          [this.organization, companyId, kind, answer],
        );
      await record(
        db,
        this.session,
        companyId,
        "change",
        `${QUESTIONS[question]} ${answer ? (answer === "yes" ? "Yes" : "No") : "Answer taken back"}`,
      );
    });
  }

  async pipelines(): Promise<Record<string, Pipeline>> {
    const rows = await this.rows<{
      id: string;
      status: string;
      next: string | null;
      companyId: string;
    }>(
      `SELECT c.map_id AS id, c.id AS "companyId", r.status, r.next_step_on AS next
       FROM company_relationships r JOIN ${COMPANIES} c ON c.id = r.company_id
       WHERE r.organization_id = $1 AND ${IN_PLAY}`,
    );
    const touches = await this.touches();
    return Object.fromEntries(
      rows.flatMap(({ id, companyId, status, next }) => {
        const stage = stageOf(status);
        const touch = touches.get(companyId) ?? NO_TOUCHES;
        return stage ? [[id, { stage, followUp: next, ...touch }]] : [];
      }),
    );
  }

  /** Our tries by company, or only those of one. */
  private async touches(companyId?: string): Promise<Map<string, Touches>> {
    const rows = await this.rows<{ company: string; kind: OutreachKind }>(
      `SELECT company_id AS company, type AS kind FROM activities
       WHERE organization_id = $1 AND removed_at IS NULL AND type IN (${OUTREACH_TYPES})
         AND ($2::uuid IS NULL OR company_id = $2)
       ORDER BY occurred_at, created_at`,
      companyId ?? null,
    );
    const result = new Map<string, Touches>();
    for (const { company, kind } of rows)
      result.set(company, countTouch(result.get(company) ?? NO_TOUCHES, kind));
    return result;
  }

  /** Writes down an email, a call or an answer, and when to come back to them. */
  logOutreach(
    id: string,
    kind: OutreachKind,
    text: string,
    followUp: string | null,
    reason: Reason | null = null,
  ): Promise<void> {
    return this.change(id, async (db, companyId) => {
      if (await this.isClient(db, companyId))
        await setRelationship(db, this.session, companyId, {
          kind: "client",
          status: "active",
          nextStepOn: followUp,
        });
      else {
        const { rows } = await db.query<{ status: string }>(
          `SELECT status FROM company_relationships WHERE organization_id = $1
           AND company_id = $2 AND kind = 'prospect' AND ended_on IS NULL`,
          [this.organization, companyId],
        );
        await setRelationship(db, this.session, companyId, {
          kind: "prospect",
          status: stageAfter(
            kind,
            rows[0] && stageOf(rows[0].status),
          ) as "contacted",
          nextStepOn: followUp,
        });
      }
      // Whoever reaches them first looks after them, until somebody says otherwise.
      await db.query(
        `UPDATE company_relationships r SET owner_id = $3
         WHERE organization_id = $1 AND company_id = $2 AND owner_id IS NULL AND ${ON_THE_BOOKS}`,
        [this.organization, companyId, this.userId],
      );
      await record(
        db,
        this.session,
        companyId,
        kind,
        [OUTREACH[kind].done, text].filter(Boolean).join(": "),
        { details: { text, ...(reason && { reason }) } },
      );
    });
  }

  private async outreach(companyId: string): Promise<OutreachItem[]> {
    return this.rows<OutreachItem>(
      `SELECT id, occurred_at AS at, type AS kind, coalesce(details ->> 'text', summary) AS text
       FROM activities WHERE organization_id = $1 AND company_id = $2
         AND removed_at IS NULL AND type IN (${OUTREACH_TYPES})
       ORDER BY occurred_at DESC, created_at DESC`,
      companyId,
    );
  }

  /** Which companies were emailed since then, once for each email. */
  async emailedSince(moment: string): Promise<string[]> {
    const rows = await this.rows<{ id: string }>(
      `SELECT c.map_id AS id FROM activities a JOIN ${COMPANIES} c ON c.id = a.company_id
       WHERE a.organization_id = $1 AND a.removed_at IS NULL AND a.type = 'email' AND a.occurred_at >= $2`,
      moment,
    );
    return rows.map(({ id }) => id);
  }

  /** Everything that passed between companies and us, oldest first. */
  allTouches(): Promise<Touch[]> {
    return this.rows<Touch>(
      `SELECT c.map_id AS "companyId", a.occurred_at AS at, a.type AS kind
       FROM activities a JOIN ${COMPANIES} c ON c.id = a.company_id
       WHERE a.organization_id = $1 AND a.removed_at IS NULL AND a.type IN (${OUTREACH_TYPES})
       ORDER BY a.occurred_at, a.created_at`,
    );
  }

  /** The regions whose businesses are here. */
  async regions(): Promise<Region[]> {
    const { rows } = await this.db.query<Region>(
      `SELECT country, province AS region, count(*)::int AS businesses, max(seen_at) AS "readAt"
       FROM directory_listings WHERE province IS NOT NULL
       GROUP BY country, province ORDER BY country, province`,
    );
    return rows;
  }

  async growth(): Promise<Growth> {
    const [row] = await this.rows<Growth>(
      `SELECT is_on AS "isOn", rounds_per_day AS "roundsPerDay" FROM growth_settings
       WHERE organization_id = $1`,
    );
    return row ?? { isOn: false, roundsPerDay: ROUNDS_PER_DAY };
  }

  async saveGrowth({ isOn, roundsPerDay }: Growth): Promise<void> {
    await this.rows(
      `INSERT INTO growth_settings (organization_id, is_on, rounds_per_day)
       VALUES ($1, $2, $3) ON CONFLICT (organization_id) DO UPDATE SET
         is_on = excluded.is_on, rounds_per_day = excluded.rounds_per_day, updated_at = now()`,
      isOn,
      roundsPerDay,
    );
  }

  /** What the engine did, newest first. */
  rounds(): Promise<Round[]> {
    return this.rows<Round>(
      `SELECT finished_at AS at, country, region, segment, reason,
         is_new_ground AS "isNewGround", sites, strong, people, picked, problem
       FROM growth_rounds WHERE organization_id = $1 ORDER BY finished_at DESC, id`,
    );
  }

  async saveRound(r: Round): Promise<void> {
    await this.rows(
      `INSERT INTO growth_rounds (organization_id, finished_at, country, region, segment, reason,
         is_new_ground, sites, strong, people, picked, problem)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
      r.at,
      r.country,
      r.region,
      r.segment,
      r.reason,
      r.isNewGround,
      r.sites,
      r.strong,
      r.people,
      r.picked,
      r.problem,
    );
  }

  async sender(): Promise<Sender | null> {
    const [row] = await this.rows<Sender>(
      `SELECT name, email, business, address FROM sender_profiles
       WHERE organization_id = $1 AND user_id = $2`,
      this.userId,
    );
    return row ?? null;
  }

  async saveSender({ name, email, business, address }: Sender): Promise<void> {
    await this.rows(
      `INSERT INTO sender_profiles (organization_id, user_id, name, business, address, email)
       VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (organization_id, user_id) DO UPDATE SET
         name = excluded.name, business = excluded.business, address = excluded.address,
         email = excluded.email, updated_at = now()`,
      this.userId,
      name,
      business,
      address,
      email,
    );
  }

  /** Microsoft's id for this app, once somebody here has registered it. */
  async outlookClient(): Promise<string | null> {
    const [row] = await this.rows<{ id: string | null }>(
      "SELECT outlook_client_id AS id FROM organizations WHERE id = $1",
    );
    return row.id;
  }

  async saveOutlookClient(id: string): Promise<void> {
    await this.rows(
      "UPDATE organizations SET outlook_client_id = $2 WHERE id = $1",
      id,
    );
  }

  /** Null clears the status and its follow-up. */
  saveStage(id: string, stage: Stage | null): Promise<void> {
    return this.change(id, (db, companyId) =>
      this.putStage(db, companyId, stage),
    );
  }

  private async putStage(
    db: Db,
    companyId: string,
    stage: Stage | null,
  ): Promise<void> {
    if (stage === "client") {
      // The sale is won, and the relationship with a client begins.
      const won = { status: "won", nextStepOn: null } as const;
      await setRelationship(db, this.session, companyId, {
        kind: "prospect",
        ...won,
      });
      return setRelationship(db, this.session, companyId, {
        kind: "client",
        status: "active",
      });
    }
    if (await this.isClient(db, companyId))
      await setRelationship(db, this.session, companyId, {
        kind: "client",
        status: "ended",
      });
    await setRelationship(db, this.session, companyId, {
      kind: "prospect",
      ...(stage
        ? { status: statusOf(stage) as "qualified" }
        : { status: "new", nextStepOn: null }),
    });
  }

  /**
   * Takes back an entry that was wrong. It leaves the counts and the card, and the status goes back to what the
   * entries before it say. A status that somebody chose apart from it stays.
   */
  removeOutreach(id: string, itemId: string): Promise<void> {
    return this.change(id, async (db, companyId) => {
      const key = [this.organization, companyId];
      const { rows } = await db.query<{ at: string; kind: OutreachKind }>(
        `UPDATE activities SET removed_at = now()
         WHERE organization_id = $1 AND company_id = $2 AND id = $3 AND removed_at IS NULL
           AND type IN (${OUTREACH_TYPES})
         RETURNING occurred_at AS at, type AS kind`,
        [...key, isUuid(itemId) ? itemId : null],
      );
      if (!rows[0]) throw notFound("entry");
      const [{ at, kind }] = rows;
      await record(
        db,
        this.session,
        companyId,
        "change",
        `Entry taken back: ${OUTREACH[kind].done}`,
      );
      const left = await db.query<{ kind: OutreachKind; isLater: boolean }>(
        `SELECT type AS kind, occurred_at > $3 AS "isLater" FROM activities
         WHERE organization_id = $1 AND company_id = $2 AND removed_at IS NULL
           AND type IN (${OUTREACH_TYPES}) ORDER BY occurred_at, created_at`,
        [...key, at],
      );
      if (left.rows.some(({ isLater }) => isLater)) return;
      // The same press may have made them a client, a no or a conversation.
      const press = await db.query<{ to: string }>(
        `UPDATE activities SET removed_at = CASE WHEN details ->> 'to' IN ('won', 'not_a_fit') THEN now() END
         WHERE organization_id = $1 AND company_id = $2 AND type = 'status_change' AND removed_at IS NULL
           AND occurred_at BETWEEN $3::timestamptz - interval '1 minute' AND $3::timestamptz + interval '1 minute'
         RETURNING details ->> 'to' AS to`,
        [...key, at],
      );
      const now = await db.query<{ status: string }>(
        `SELECT status FROM company_relationships r
         WHERE organization_id = $1 AND company_id = $2 AND ${IN_PLAY}`,
        key,
      );
      const stage = now.rows[0] ? stageOf(now.rows[0].status) : null;
      const ending = { client: "won", notFit: "not_a_fit" }[stage as string];
      if (ending && !press.rows.some(({ to }) => to === ending)) return;
      const chosen = await db.query<{ to: string }>(
        `SELECT details ->> 'to' AS to FROM activities
         WHERE organization_id = $1 AND company_id = $2 AND type = 'status_change'
           AND removed_at IS NULL AND details ->> 'kind' = 'prospect'
           AND details ->> 'to' IN ('research', 'qualified', 'contact', 'ready')
         ORDER BY occurred_at DESC, created_at DESC LIMIT 1`,
        key,
      );
      await this.putStage(
        db,
        companyId,
        left.rows.reduce(
          (before: Stage | null, item) => stageAfter(item.kind, before),
          chosen.rows[0] ? stageOf(chosen.rows[0].to) : null,
        ),
      );
      // The day to come back belonged to the entry.
      if (!left.rows.length)
        await db.query(
          `UPDATE company_relationships r SET next_step_on = NULL
           WHERE organization_id = $1 AND company_id = $2 AND ${IN_PLAY}`,
          key,
        );
    });
  }

  /** Corrects the words of an entry. */
  changeOutreach(id: string, itemId: string, text: string): Promise<void> {
    return this.change(id, async (db, companyId) => {
      const { rows } = await db.query<{ kind: OutreachKind }>(
        `SELECT type AS kind FROM activities WHERE organization_id = $1 AND company_id = $2
           AND id = $3 AND removed_at IS NULL AND type IN (${OUTREACH_TYPES})`,
        [this.organization, companyId, isUuid(itemId) ? itemId : null],
      );
      if (!rows[0]) throw notFound("entry");
      await db.query(
        `UPDATE activities SET summary = $2, details = details || jsonb_build_object('text', $3::text)
         WHERE id = $1`,
        [
          itemId,
          [OUTREACH[rows[0].kind].done, text].filter(Boolean).join(": "),
          text,
        ],
      );
    });
  }

  /** Who works here, for choosing who looks after a prospect. */
  members(): Promise<Member[]> {
    return this.rows<Member>(
      `SELECT u.id, u.name FROM organization_members m JOIN users u ON u.id = m.user_id
       WHERE m.organization_id = $1 ORDER BY m.created_at, u.id`,
    );
  }

  /** Who looks after each prospect. */
  async owners(): Promise<Record<string, string>> {
    const rows = await this.rows<{ id: string; owner: string }>(
      `SELECT c.map_id AS id, r.owner_id AS owner
       FROM company_relationships r JOIN ${COMPANIES} c ON c.id = r.company_id
       WHERE r.organization_id = $1 AND r.owner_id IS NOT NULL AND ${ON_THE_BOOKS}`,
    );
    return Object.fromEntries(rows.map(({ id, owner }) => [id, owner]));
  }

  async saveOwner(id: string, userId: string | null): Promise<void> {
    // Read before the change: inside it, a second question would wait for ever.
    const members = await this.members();
    return this.change(id, async (db, companyId) => {
      const member = userId && members.find((one) => one.id === userId);
      if (userId && !member) throw notFound("member");
      const update = () =>
        db.query(
          `UPDATE company_relationships r SET owner_id = $3
           WHERE organization_id = $1 AND company_id = $2 AND ${ON_THE_BOOKS}`,
          [this.organization, companyId, userId],
        );
      if (!(await update()).rowCount) {
        await this.putStage(db, companyId, null);
        await update();
      }
      await record(
        db,
        this.session,
        companyId,
        "change",
        member ? `${member.name} looks after them` : "Nobody looks after them",
      );
    });
  }

  private async isClient(db: Db, companyId: string): Promise<boolean> {
    const { rowCount } = await db.query(
      `SELECT 1 FROM company_relationships WHERE organization_id = $1
         AND company_id = $2 AND kind = 'client' AND ended_on IS NULL`,
      [this.organization, companyId],
    );
    return !!rowCount;
  }

  saveFollowUp(id: string, date: string | null): Promise<void> {
    return this.change(id, async (db, companyId) => {
      const { rowCount } = await db.query(
        `UPDATE company_relationships SET next_step_on = $3 WHERE organization_id = $1
           AND company_id = $2 AND kind IN ('prospect', 'client') AND ended_on IS NULL`,
        [this.organization, companyId, date],
      );
      if (rowCount)
        await record(
          db,
          this.session,
          companyId,
          "change",
          date ? `Follow up on ${date}` : "Follow-up taken away",
        );
    });
  }

  /** For companies with a check or an answer. Scored here, so new rules apply at once. */
  async fits(): Promise<Record<string, FitSummary>> {
    const named = new Set(
      (await this.contacts())
        .filter(({ title }) => canDecide(title))
        .map(({ companyId }) => companyId),
    );
    // Put together here: the database plans this badly while it is still filling up.
    const companies = await this.rows<{
      companyId: string;
      id: string;
      segment: string;
      locations: number;
    }>(
      `SELECT c.id AS "companyId", c.map_id AS id, c.segment,
         coalesce(c.locations, 1) AS locations
       FROM ${COMPANIES} c`,
    );
    const runs = await this.byKey<{ run: string; status: "done" }>(
      `SELECT company_id AS key, id AS run, status FROM ${LATEST} r`,
      CHECK,
    );
    const queued = await this.byKey(
      `SELECT company_id AS key FROM research_queue
       WHERE organization_id = $1 AND method = $2`,
      CHECK,
    );
    const seen = await this.byKey<{ kinds: EvidenceKind[] }>(
      `SELECT research_run_id AS key, array_agg(kind) AS kinds FROM facts
       WHERE organization_id = $1 AND research_run_id IS NOT NULL GROUP BY 1`,
    );
    const answered = await this.byKey<{ answers: Answers }>(
      `SELECT company_id AS key, jsonb_object_agg(substr(kind, 8), content) AS answers
       FROM facts WHERE organization_id = $1 AND kind LIKE 'answer.%' GROUP BY 1`,
    );
    const rows = companies.flatMap(({ companyId, ...company }) => {
      const run = runs.get(companyId);
      const answers = answered.get(companyId)?.answers ?? null;
      const status: Check["status"] | null = queued.has(companyId)
        ? "queued"
        : (run?.status ?? null);
      if (!status && !answers) return [];
      const kinds = status === "done" ? seen.get(run!.run)?.kinds : null;
      return [{ ...company, status, kinds, answers }];
    });
    return Object.fromEntries(
      rows.map(({ id, segment, locations, status, kinds, answers }) => {
        // Which things were seen makes the score. The words are only for the company card.
        const evidence = (kinds ?? []).map((kind) => ({
          kind,
          quote: "",
          url: "",
        }));
        const fit =
          status === "done" || answers
            ? scoreFit(
                { segment: segmentOf(segment), locations },
                evidence,
                answers ?? {},
                named.has(id),
              )
            : null;
        return [
          id,
          {
            status,
            score: fit?.score ?? null,
            priority: fit?.priority ?? null,
            ...seenIn(evidence),
          },
        ];
      }),
    );
  }

  /** Adds a person, or corrects the one with this name. */
  saveContact(
    id: string,
    {
      name,
      title,
      email,
      phone,
    }: Record<"name", string> &
      Record<"title" | "email" | "phone", string | null>,
    source = "Added by hand",
  ): Promise<void> {
    return this.change(id, async (db, companyId) => {
      // Another address needs its own proof, so what we knew about the old one goes.
      const { rows } = await db.query<{ id: string }>(
        `INSERT INTO contacts AS c
           (organization_id, company_id, name, title, email, phone, source, is_edited)
         VALUES ($1, $2, $3, $4, lower($5), $6, $7, true)
         ON CONFLICT (company_id, lower(name)) DO UPDATE SET
           title = excluded.title, email = excluded.email, phone = excluded.phone,
           is_edited = true, deleted_at = NULL,
           casl_basis = CASE WHEN c.email = excluded.email THEN c.casl_basis
             ELSE 'none_recorded' END,
           casl_evidence_note = CASE WHEN c.email = excluded.email THEN c.casl_evidence_note END,
           casl_evidence_url = CASE WHEN c.email = excluded.email THEN c.casl_evidence_url END
         RETURNING id`,
        [this.organization, companyId, name, title, email, phone, source],
      );
      await record(
        db,
        this.session,
        companyId,
        "change",
        "Contact saved by hand",
        { contactId: rows[0].id },
      );
    });
  }

  removeContact(id: string): Promise<void> {
    return this.db.transaction(async (db) => {
      const { rows } = await db.query<{ company_id: string }>(
        `UPDATE contacts SET deleted_at = now()
         WHERE organization_id = $1 AND id::text = $2 AND deleted_at IS NULL
         RETURNING company_id`,
        [this.organization, id],
      );
      if (rows[0])
        await record(
          db,
          this.session,
          rows[0].company_id,
          "change",
          "Contact removed",
          { contactId: id },
        );
    });
  }

  saveNotes(id: string, text: string): Promise<void> {
    return this.change(id, async (db, companyId) => {
      await db.query(
        "UPDATE companies SET notes = $3 WHERE organization_id = $1 AND id = $2",
        [this.organization, companyId, text || null],
      );
      await record(db, this.session, companyId, "change", "Notes changed");
    });
  }

  /** Every company in at least one list, or with a status. */
  async savedCompanies(): Promise<Company[]> {
    const rows = await this.rows<Company>(
      `SELECT c.map_id AS id, ${COMPANY} FROM ${COMPANIES} c
       WHERE EXISTS (SELECT 1 FROM prospect_list_entries e
         WHERE e.company_id = c.id AND e.deleted_at IS NULL)
         OR EXISTS (SELECT 1 FROM company_relationships r WHERE r.company_id = c.id
           AND ${IN_PLAY})
       ORDER BY lower(c.name), c.id`,
    );
    return rows.map(toCompany);
  }

  /** Finds the list with this name, or makes it. */
  async createList(name: string, isDaily = false): Promise<string> {
    await this.rows(
      `INSERT INTO prospect_lists (organization_id, name, type, list_date, max_companies, max_top)
       VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING`,
      name,
      isDaily ? "daily" : "custom",
      isDaily ? name : null,
      isDaily ? DAILY_TARGET : null,
      TOP_TARGET,
    );
    const [list] = await this.rows<{ id: string }>(
      "SELECT id FROM prospect_lists WHERE organization_id = $1 AND lower(name) = lower($2)",
      name,
    );
    return list.id;
  }

  /** Returns how many were added. A daily list stops at its target. */
  addToList(listId: string, ids: readonly string[]): Promise<number> {
    return this.db.transaction(async (db) => {
      const list = await this.lock(db, listId);
      if (!list) return 0;
      await this.ensure(db, ids, "Added from the map");
      const { rows } = await db.query<{ id: string }>(
        `INSERT INTO prospect_list_entries AS e
           (organization_id, prospect_list_id, company_id, created_at)
         SELECT $1, $2, company_id, now() + n * interval '1 microsecond' FROM (
           SELECT c.id AS company_id, min(t.n) AS n
           FROM unnest($3::text[]) WITH ORDINALITY AS t (id, n)
           JOIN company_identifiers i ON i.organization_id = $1 AND i.source = '${LISTING}'
             AND i.external_id = t.id
           JOIN companies c ON c.id = i.company_id AND c.deleted_at IS NULL
           WHERE NOT EXISTS (SELECT 1 FROM prospect_list_entries o
             WHERE o.prospect_list_id = $2 AND o.company_id = c.id AND o.deleted_at IS NULL)
           GROUP BY c.id ORDER BY n LIMIT $4) new
         ORDER BY n
         ON CONFLICT (prospect_list_id, company_id) DO UPDATE SET deleted_at = NULL,
           is_top_10_selected = false, rank = NULL, created_at = excluded.created_at
         RETURNING company_id AS id`,
        [this.organization, listId, ids, list.room],
      );
      const added = rows.map(({ id }) => id);
      await db.query(
        `INSERT INTO company_relationships (organization_id, company_id, kind, status)
         SELECT $1, id, 'prospect', 'new' FROM unnest($2::uuid[]) AS id ON CONFLICT DO NOTHING`,
        [this.organization, added],
      );
      await db.query(
        `INSERT INTO activities (organization_id, company_id, user_id, type, summary, details)
         SELECT $1, id, $2, 'change', $3, $4 FROM unnest($5::uuid[]) AS id`,
        [
          this.organization,
          this.session.userId,
          `Added to list ${list.name}`,
          { listId },
          added,
        ],
      );
      return added.length;
    });
  }

  /** The companies chosen for a personal pitch. */
  async top(listId: string): Promise<string[]> {
    const rows = await this.rows<{ id: string }>(
      `SELECT c.map_id AS id FROM prospect_list_entries e JOIN ${COMPANIES} c ON c.id = e.company_id
       WHERE e.prospect_list_id::text = $2 AND e.is_top_10_selected AND e.deleted_at IS NULL
       ORDER BY e.rank NULLS LAST, e.created_at`,
      listId,
    );
    return rows.map(({ id }) => id);
  }

  /**
   * Chooses a company for the top 10, or takes it out. False when the 10 are taken or the
   * company's site refuses marketing email.
   */
  setTop(listId: string, id: string, isTop: boolean): Promise<boolean> {
    return this.db.transaction(async (db) => {
      const list = await this.lock(db, listId);
      const companyId = await this.find(db, id);
      if (!list || !companyId) return false;
      if (isTop && (list.top <= 0 || (await this.refuses(db, companyId))))
        return false;
      const { rowCount } = await db.query(
        `UPDATE prospect_list_entries SET is_top_10_selected = $4, rank = NULL
         WHERE organization_id = $1 AND prospect_list_id = $2 AND company_id = $3
           AND deleted_at IS NULL AND is_top_10_selected <> $4`,
        [this.organization, listId, companyId, isTop],
      );
      if (rowCount)
        await record(
          db,
          this.session,
          companyId,
          "change",
          `${isTop ? "Chosen for" : "Taken out of"} the top ${TOP_TARGET} of ${list.name}`,
          { details: { listId } },
        );
      return true;
    });
  }

  private async refuses(db: Db, companyId: string): Promise<boolean> {
    const { rowCount } = await db.query(
      `SELECT 1 FROM facts WHERE kind = 'refusesEmail' AND research_run_id =
         (SELECT id FROM research_runs WHERE organization_id = $1 AND company_id = $2
            AND method = $3 ORDER BY finished_at DESC LIMIT 1)`,
      [this.organization, companyId, FULL],
    );
    return !!rowCount;
  }

  /** Fills the places left in the top 10 with the best scores. */
  async suggestTop(listId: string): Promise<void> {
    const fits = await this.fits();
    const pipelines = await this.pipelines();
    const chosen = new Set(await this.top(listId));
    const candidates = ((await this.list(listId))?.companies ?? [])
      .filter(
        ({ id }) =>
          !chosen.has(id) &&
          fits[id]?.score &&
          pipelines[id]?.stage !== "notFit",
      )
      .sort((a, b) => compareFit(fits[a.id], fits[b.id]));
    let left = TOP_TARGET - chosen.size;
    for (const { id } of candidates)
      if (left > 0 && (await this.setTop(listId, id, true))) left--;
  }

  removeFromList(listId: string, id: string): Promise<void> {
    return this.db.transaction(async (db) => {
      const list = await this.lock(db, listId);
      const companyId = await this.find(db, id);
      if (!list || !companyId) return;
      const { rowCount } = await db.query(
        `UPDATE prospect_list_entries
         SET deleted_at = now(), is_top_10_selected = false, rank = NULL
         WHERE organization_id = $1 AND prospect_list_id = $2 AND company_id = $3
           AND deleted_at IS NULL`,
        [this.organization, listId, companyId],
      );
      if (rowCount)
        await record(
          db,
          this.session,
          companyId,
          "change",
          `Removed from list ${list.name}`,
          { details: { listId } },
        );
    });
  }

  /** The companies in it, and their history, stay. */
  deleteList(id: string): Promise<void> {
    return this.db.transaction(async (db) => {
      if (!(await this.lock(db, id))) return;
      const key = [this.organization, id];
      await db.query(
        "UPDATE campaigns SET prospect_list_id = NULL WHERE organization_id = $1 AND prospect_list_id = $2",
        key,
      );
      await db.query(
        "DELETE FROM prospect_list_entries WHERE organization_id = $1 AND prospect_list_id = $2",
        key,
      );
      await db.query(
        "DELETE FROM prospect_lists WHERE organization_id = $1 AND id = $2",
        key,
      );
    });
  }

  /** Locks a list, so that its places are counted by one writer at a time. */
  private async lock(db: Db, listId: string) {
    if (!isUuid(listId)) return null;
    const key = [this.organization, listId];
    const list = await db.query<{
      name: string;
      max: number | null;
      top: number;
    }>(
      `SELECT name, max_companies AS max, max_top AS top FROM prospect_lists
       WHERE organization_id = $1 AND id = $2 FOR UPDATE`,
      key,
    );
    if (!list.rows[0]) return null;
    const { rows } = await db.query<{ all: number; top: number }>(
      `SELECT count(*)::int AS all, count(*) FILTER (WHERE is_top_10_selected)::int AS top
       FROM prospect_list_entries
       WHERE organization_id = $1 AND prospect_list_id = $2 AND deleted_at IS NULL`,
      key,
    );
    const { name, max, top } = list.rows[0];
    return {
      name,
      /** Places left, or null when there is no limit. */
      room: max === null ? null : Math.max(0, max - rows[0].all),
      top: top - rows[0].top,
    };
  }

  /** Our own id of a company, or null for a business that is only in the directory. */
  private async find(db: Db, id: string): Promise<string | null> {
    const { rows } = await db.query<{ id: string }>(
      `SELECT c.id FROM company_identifiers i JOIN companies c ON c.id = i.company_id
       WHERE i.organization_id = $1 AND i.source = '${LISTING}' AND i.external_id = $2
         AND c.deleted_at IS NULL
       UNION ALL SELECT id FROM companies
       WHERE organization_id = $1 AND id = $3::uuid AND deleted_at IS NULL`,
      [this.organization, id, isUuid(id) ? id : null],
    );
    return rows[0]?.id ?? null;
  }

  private ensure(db: Db, ids: readonly string[], summary: string) {
    return ensureCompanies(
      db,
      this.organization,
      ids,
      summary,
      this.session.userId,
    );
  }

  /** Changes one company, which becomes ours if it is only in the directory. */
  private change(
    id: string,
    work: (db: Db, companyId: string) => Promise<unknown>,
  ): Promise<void> {
    return this.db.transaction(async (db) => {
      await this.ensure(db, [id], "Added from the map");
      const companyId = await this.find(db, id);
      if (!companyId) throw notFound("company");
      // One change at a time to each company.
      await db.query(
        "SELECT 1 FROM companies WHERE organization_id = $1 AND id = $2 FOR UPDATE",
        [this.organization, companyId],
      );
      await work(db, companyId);
    });
  }
}

const segmentOf = (segment: string | null): Company["segment"] =>
  segment && segment in SEGMENTS ? (segment as Company["segment"]) : "other";

const toCompany = (row: Company): Company => ({
  ...row,
  segment: segmentOf(row.segment),
});
