/**
 * The app's store for the preview page: SQLite in the browser's memory, because a page on claude.ai
 * has no server and no PostgreSQL. It does what `src/data/app-store.ts` does; both run the same tests.
 */
import { DatabaseSync, type StatementSync } from "node:sqlite";
import { MIGRATIONS } from "../platform/old-file.ts";
import type { Store as AppStore } from "../src/data/app-store.ts";
import type { Listing } from "../src/data/directory.ts";
import { type Country, openOrder } from "../src/lib/countries.ts";
import {
  type Answers,
  type Check,
  type Company,
  type CompanyRecord,
  type Contact,
  DAILY_TARGET,
  ROUNDS_PER_DAY,
  type Evidence,
  type Findings,
  type Growth,
  type Region,
  type Round,
  type Touch,
  type FitSummary,
  type OutreachItem,
  type OutreachKind,
  type Pipeline,
  type InstagramAccount,
  type InstagramReview,
  type LinkedInMessage,
  type Question,
  type RecordSummary,
  type Research,
  type SavedList,
  type Sender,
  type Stage,
  TOP_TARGET,
} from "../src/data/model.ts";
import { canDecide, readable, seniority } from "../src/data/seniority.ts";
import {
  countTouch,
  NO_TOUCHES,
  stageAfter,
  type Touches,
} from "../src/features/outreach/plan.ts";
import type { Reason } from "../src/features/outreach/templates.ts";
import { compareFit, scoreFit, seenIn } from "../src/features/fit/score.ts";

/** The same methods, which may answer at once. */
type Like<T> = {
  [K in keyof T]: T[K] extends (...input: infer I) => Promise<infer O>
    ? (...input: I) => O | Promise<O>
    : T[K];
};

export class Store implements Like<AppStore> {
  private readonly db: DatabaseSync;

  constructor(path: string) {
    this.db = new DatabaseSync(path);
    this.db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
    this.migrate();
    this.db.exec(
      `CREATE TABLE IF NOT EXISTS instagram (company_id TEXT PRIMARY KEY REFERENCES companies, review TEXT NOT NULL) STRICT;
       CREATE TABLE IF NOT EXISTS linkedin (company_id TEXT PRIMARY KEY REFERENCES companies, message TEXT NOT NULL) STRICT`,
    );
  }

  /** Brings a file from any earlier version up to date. */
  private migrate(): void {
    const version = this.db.prepare("PRAGMA user_version").get()!
      .user_version as number;
    if (version > MIGRATIONS.length)
      throw new Error("This data was saved by a newer version of the app");
    for (const [index, sql] of MIGRATIONS.entries()) {
      if (index < version) continue;
      this.transaction(() =>
        this.db.exec(`${sql}; PRAGMA user_version = ${index + 1}`),
      );
    }
  }

  /** When a country's directory was last read, or null before the first time. */
  readAt(country: Country = "CA"): string | null {
    const row = this.db
      .prepare("SELECT max(seen_at) AS at FROM companies WHERE country = ?")
      .get(country);
    return (row?.at as string | null) ?? null;
  }

  replaceDirectory(listings: readonly Listing[], now: Date): void {
    const at = now.toISOString();
    const insert = this.db.prepare(`
      INSERT INTO companies (id, name, segment, activity, locations, phone, website, email,
        address, city, province, lng, lat, seen_at, country)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (id) DO UPDATE SET
        name = excluded.name, segment = excluded.segment, activity = excluded.activity,
        locations = excluded.locations, phone = excluded.phone, website = excluded.website,
        email = excluded.email, address = excluded.address, city = excluded.city,
        province = excluded.province, lng = excluded.lng, lat = excluded.lat, seen_at = excluded.seen_at`);
    this.transaction(() => {
      for (const c of listings) {
        insert.run(
          c.id,
          c.name,
          c.segment,
          c.activity,
          c.locations,
          c.phone,
          c.website,
          c.email,
          c.address,
          c.city,
          c.province,
          c.lng,
          c.lat,
          at,
          c.country,
        );
      }
    });
  }

  takeStock(): void {}

  /** Companies in the latest reading of a country's directory. */
  companies(country: Country = "CA"): Company[] {
    return this.db
      .prepare(
        `WITH l AS (SELECT *, CASE WHEN ?2 THEN coalesce(province, '') END AS part
           FROM companies WHERE country = ?1)
         SELECT l.* FROM l JOIN (SELECT part, max(seen_at) AS at FROM l GROUP BY part) latest
           ON latest.part IS l.part AND latest.at = l.seen_at`,
      )
      .all(country, Number(openOrder(country).length > 0))
      .map(toCompany);
  }

  lists(): SavedList[] {
    return this.db
      .prepare(
        `
        SELECT l.id, l.name, l.is_daily AS isDaily, count(c.company_id) AS count
        FROM lists l LEFT JOIN list_companies c ON c.list_id = l.id
        GROUP BY l.id ORDER BY l.id DESC`,
      )
      .all()
      .map(
        (row) =>
          ({ ...row, id: String(row.id), isDaily: !!row.isDaily }) as SavedList,
      );
  }

  list(id: string): { list: SavedList; companies: Company[] } | null {
    const list = this.lists().find((item) => item.id === id);
    if (!list) return null;
    const companies = this.db
      .prepare(
        `
        SELECT c.* FROM list_companies l JOIN companies c ON c.id = l.company_id
        WHERE l.list_id = ? ORDER BY l.rowid`,
      )
      .all(id)
      .map(toCompany);
    return { list, companies };
  }

  /** The lists each saved company is in. */
  memberships(): Record<string, string[]> {
    const result: Record<string, string[]> = {};
    for (const row of this.db.prepare("SELECT * FROM list_companies").all()) {
      (result[row.company_id as string] ??= []).push(String(row.list_id));
    }
    return result;
  }

  /** The shared company record behind the map, the lists and outbound. */
  company(id: string): Company | null {
    const row = this.db.prepare("SELECT * FROM companies WHERE id = ?").get(id);
    return row ? toCompany(row) : null;
  }

  names(ids: readonly string[]): Record<string, string> {
    return Object.fromEntries(
      ids.flatMap((id) => {
        const company = this.company(id);
        return company ? [[id, company.name]] : [];
      }),
    );
  }

  record(id: string): CompanyRecord | null {
    const company = this.company(id);
    if (!company) return null;
    const row = this.db
      .prepare("SELECT * FROM research WHERE company_id = ?")
      .get(id);
    const notes = this.db
      .prepare("SELECT text FROM notes WHERE company_id = ?")
      .get(id);
    return {
      company,
      research: row ? toResearch(row) : null,
      check: this.check(id),
      answers: this.answers()[id] ?? {},
      instagram: this.instagramReviews()[id] ?? null,
      linkedin: this.linkedIn()[id] ?? null,
      pipeline: this.pipelines()[id] ?? null,
      contacts: this.contacts(id),
      notes: (notes?.text as string) ?? "",
      outreach: this.outreach(id),
      sender: this.sender(),
      lists: this.lists(),
      memberOf: this.memberships()[id] ?? [],
      // The page keeps what the user decided, not when.
      history: [],
      ownerId: null,
      members: [],
    };
  }

  /** People at one company or at all of them, most senior first. */
  contacts(companyId?: string): Contact[] {
    return this.db
      .prepare(
        `SELECT *, (SELECT json_extract(findings, '$.refusesEmail') FROM research r
           WHERE r.company_id = contacts.company_id) IS NOT NULL AS refuses
         FROM contacts WHERE is_removed = 0 AND company_id = coalesce(?, company_id)
         ORDER BY id`,
      )
      .all(companyId ?? null)
      .map(toContact)
      .sort((a, b) => seniority(a.title) - seniority(b.title));
  }

  /** For companies that have been researched or have a contact. */
  summaries(): Record<string, RecordSummary> {
    const result: Record<string, RecordSummary> = {};
    const of = (id: string) =>
      (result[id] ??= {
        status: null,
        lead: null,
        hasDecisionMaker: false,
        refusesEmail: false,
      });
    for (const row of this.db.prepare("SELECT * FROM research").all()) {
      const research = toResearch(row);
      const summary = of(row.company_id as string);
      summary.status = research.status;
      if (research.status === "done")
        summary.refusesEmail = !!research.findings.refusesEmail;
    }
    for (const contact of this.contacts()) {
      const summary = of(contact.companyId);
      summary.lead ??= contact;
      if (canDecide(contact.title)) summary.hasDecisionMaker = true;
    }
    return result;
  }

  /** Puts companies in the queue. Returns how many joined it. */
  queueResearch(ids: readonly string[], again = false): number {
    const insert = this.db.prepare(`
      INSERT INTO research (company_id, status) SELECT id, 'queued' FROM companies WHERE id = ?
      ON CONFLICT (company_id) DO UPDATE SET status = 'queued' WHERE ${again ? "status <> 'queued'" : "FALSE"}`);
    return this.runForEach(insert, ids);
  }

  /** Puts companies that have not been checked, or could not be read, in the queue. */
  queueChecks(ids: readonly string[]): number {
    const insert = this.db.prepare(`
      INSERT INTO checks (company_id, status) SELECT id, 'queued' FROM companies WHERE id = ?
      ON CONFLICT (company_id) DO UPDATE SET status = 'queued' WHERE status = 'unavailable'`);
    return this.runForEach(insert, ids);
  }

  private runForEach(statement: StatementSync, ids: readonly string[]) {
    let changed = 0;
    this.transaction(() => {
      for (const id of ids) changed += Number(statement.run(id).changes);
    });
    return changed;
  }

  nextInQueue(
    method: Parameters<AppStore["nextInQueue"]>[0],
    taken: readonly string[] = [],
  ): Company | null {
    const table = method === "home-page-check" ? "checks" : "research";
    const row = this.db
      .prepare(
        `SELECT c.* FROM ${table} k JOIN companies c ON c.id = k.company_id
         WHERE k.status = 'queued' AND c.id NOT IN (SELECT value FROM json_each(?))
         ORDER BY k.rowid LIMIT 1`,
      )
      .get(JSON.stringify(taken));
    return row ? toCompany(row) : null;
  }

  saveCheck(
    companyId: string,
    result: { evidence: Evidence[] } | { reason: string },
    now: Date,
  ): void {
    const done = "evidence" in result;
    this.db
      .prepare(
        `INSERT INTO checks VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (company_id) DO UPDATE SET status = excluded.status,
           finished_at = excluded.finished_at, reason = excluded.reason,
           evidence = excluded.evidence`,
      )
      .run(
        companyId,
        done ? "done" : "unavailable",
        now.toISOString(),
        done ? null : result.reason,
        done ? JSON.stringify(result.evidence) : null,
      );
  }

  private check(id: string): Check | null {
    const row = this.db
      .prepare("SELECT * FROM checks WHERE company_id = ?")
      .get(id);
    return row ? toCheck(row) : null;
  }

  private answers(): Record<string, Answers> {
    const result: Record<string, Answers> = {};
    for (const row of this.db.prepare("SELECT * FROM answers").all())
      (result[row.company_id as string] ??= {})[row.question as Question] =
        row.answer as "yes" | "no";
    return result;
  }

  instagramAccounts(): InstagramAccount[] {
    return this.db
      .prepare(
        `SELECT k.company_id AS companyId, c.country, json_extract(e.value, '$.quote') AS account
         FROM checks k JOIN companies c ON c.id = k.company_id, json_each(k.evidence) e
         WHERE k.status = 'done' AND json_extract(e.value, '$.kind') = 'instagram'
         GROUP BY k.company_id`,
      )
      .all()
      .map((row) => ({ ...row }) as InstagramAccount);
  }

  instagramReviews(): Record<string, InstagramReview> {
    return Object.fromEntries(
      this.db
        .prepare("SELECT * FROM instagram")
        .all()
        .map((row) => [row.company_id, JSON.parse(row.review as string)]),
    );
  }

  saveInstagram(companyId: string, review: InstagramReview): void {
    this.db
      .prepare("INSERT OR REPLACE INTO instagram VALUES (?, ?)")
      .run(companyId, JSON.stringify(review));
  }

  linkedIn(): Record<string, LinkedInMessage> {
    return Object.fromEntries(
      this.db
        .prepare("SELECT * FROM linkedin")
        .all()
        .map((row) => [row.company_id, JSON.parse(row.message as string)]),
    );
  }

  saveLinkedIn(companyId: string, message: LinkedInMessage | null): void {
    if (message)
      this.db
        .prepare("INSERT OR REPLACE INTO linkedin VALUES (?, ?)")
        .run(companyId, JSON.stringify(message));
    else
      this.db
        .prepare("DELETE FROM linkedin WHERE company_id = ?")
        .run(companyId);
  }

  /** Null takes the answer back. */
  saveAnswer(
    companyId: string,
    question: Question,
    answer: "yes" | "no" | null,
  ): void {
    if (answer)
      this.db
        .prepare(
          "INSERT INTO answers VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET answer = excluded.answer",
        )
        .run(companyId, question, answer);
    else
      this.db
        .prepare("DELETE FROM answers WHERE company_id = ? AND question = ?")
        .run(companyId, question);
  }

  pipelines(): Record<string, Pipeline> {
    const touches = new Map<string, Touches>();
    for (const row of this.db
      .prepare("SELECT company_id, kind FROM outreach ORDER BY at")
      .all()) {
      const id = row.company_id as string;
      touches.set(
        id,
        countTouch(touches.get(id) ?? NO_TOUCHES, row.kind as OutreachKind),
      );
    }
    return Object.fromEntries(
      this.db
        .prepare("SELECT company_id, stage, follow_up FROM pipeline")
        .all()
        .map((row) => [
          row.company_id as string,
          {
            stage: row.stage as Stage,
            followUp: row.follow_up as string | null,
            ...(touches.get(row.company_id as string) ?? NO_TOUCHES),
          },
        ]),
    );
  }

  /** Null clears the status and its follow-up. */
  saveStage(companyId: string, stage: Stage | null): void {
    if (stage)
      this.db
        .prepare(
          `INSERT INTO pipeline VALUES (?, ?, NULL, ?) ON CONFLICT (company_id) DO UPDATE SET
             stage = excluded.stage, changed_at = excluded.changed_at`,
        )
        .run(companyId, stage, new Date().toISOString());
    else
      this.db
        .prepare("DELETE FROM pipeline WHERE company_id = ?")
        .run(companyId);
  }

  /** Writes down an email, a call or an answer, and when to come back to them. */
  logOutreach(
    companyId: string,
    kind: OutreachKind,
    text: string,
    followUp: string | null,
    reason: Reason | null = null,
  ): void {
    const before = this.pipelines()[companyId]?.stage;
    this.transaction(() => {
      // Two in the same millisecond keep their order.
      const last = this.db
        .prepare("SELECT max(at) AS at FROM outreach WHERE company_id = ?")
        .get(companyId)?.at as string | null;
      const at = Math.max(Date.now(), last ? Date.parse(last) + 1 : 0);
      this.db
        .prepare("INSERT INTO outreach VALUES (?, ?, ?, ?, ?)")
        .run(companyId, new Date(at).toISOString(), kind, text, reason);
      this.saveStage(companyId, stageAfter(kind, before));
      this.saveFollowUp(companyId, followUp);
    });
  }

  private outreach(companyId: string): OutreachItem[] {
    return this.db
      .prepare(
        "SELECT at AS id, at, kind, text FROM outreach WHERE company_id = ? ORDER BY at DESC",
      )
      .all(companyId)
      .map((row) => ({ ...row }) as OutreachItem);
  }

  removeOutreach(companyId: string, id: string): void {
    this.transaction(() => {
      const items = this.outreach(companyId);
      this.db
        .prepare("DELETE FROM outreach WHERE company_id = ? AND at = ?")
        .run(companyId, id);
      if (items[0]?.id !== id) return;
      const left = items.slice(1).toReversed();
      this.saveStage(
        companyId,
        left.reduce(
          (before: Stage | null, { kind }) => stageAfter(kind, before),
          null,
        ),
      );
    });
  }

  changeOutreach(companyId: string, id: string, text: string): void {
    this.db
      .prepare("UPDATE outreach SET text = ? WHERE company_id = ? AND at = ?")
      .run(text, companyId, id);
  }

  members = () => [];
  owners = (): Record<string, string> => ({});
  saveOwner = (): void => {};

  /** There is only one user. */
  readonly userId = "preview";
  outlookClient = (): string | null => null;
  saveOutlookClient = (): void => {};

  sender(): Sender | null {
    const row = this.db
      .prepare("SELECT name, email, business, address FROM sender")
      .get();
    return row ? ({ ...row } as Sender) : null;
  }

  saveSender({ name, email, business, address }: Sender): void {
    this.db
      .prepare("INSERT OR REPLACE INTO sender VALUES (1, ?, ?, ?, ?)")
      .run(name, email, business, address);
  }

  saveFollowUp(companyId: string, date: string | null): void {
    this.db
      .prepare("UPDATE pipeline SET follow_up = ? WHERE company_id = ?")
      .run(date, companyId);
  }

  /** For companies with a check or an answer. Scored here, so new rules apply at once. */
  fits(): Record<string, FitSummary> {
    const answers = this.answers();
    const named = new Set(
      this.contacts()
        .filter(({ title }) => canDecide(title))
        .map(({ companyId }) => companyId),
    );
    const result: Record<string, FitSummary> = {};
    const rows = this.db
      .prepare(
        `SELECT c.id, c.segment, c.locations, k.company_id, k.status, k.finished_at, k.reason,
           k.evidence
         FROM companies c LEFT JOIN checks k ON k.company_id = c.id
         WHERE k.company_id IS NOT NULL OR c.id IN (SELECT company_id FROM answers)`,
      )
      .all();
    for (const row of rows) {
      const id = row.id as string;
      const check = row.company_id ? toCheck(row) : null;
      const evidence = check?.status === "done" ? check.evidence : [];
      const known = check?.status === "done" || !!answers[id];
      const fit = known
        ? scoreFit(
            row as unknown as Pick<Company, "segment" | "locations">,
            evidence,
            answers[id],
            named.has(id),
          )
        : null;
      result[id] = {
        status: check?.status ?? null,
        score: fit?.score ?? null,
        priority: fit?.priority ?? null,
        ...seenIn(evidence),
      };
    }
    return result;
  }

  saveFindings(
    companyId: string,
    { people, evidence, ...rest }: Findings,
    now: Date,
  ): void {
    const insert = this.db.prepare(`
      INSERT INTO contacts (company_id, name, title, email, source_url, is_edited)
      VALUES (?, ?, ?, ?, ?, 0)
      ON CONFLICT (company_id, name) DO UPDATE SET
        title = excluded.title, email = excluded.email, source_url = excluded.source_url
      WHERE is_edited = 0`);
    this.transaction(() => {
      this.saveCheck(companyId, { evidence }, now);
      this.db
        .prepare(
          `UPDATE research SET status = 'done', finished_at = ?, reason = NULL, findings = ?
           WHERE company_id = ?`,
        )
        .run(now.toISOString(), JSON.stringify(rest), companyId);
      // People the site no longer names have probably left.
      this.db
        .prepare(
          "DELETE FROM contacts WHERE company_id = ? AND is_edited = 0 AND is_removed = 0",
        )
        .run(companyId);
      for (const p of people)
        insert.run(companyId, p.name, p.title, p.email, p.url);
    });
  }

  /** Earlier contacts stay: failing to read a site says nothing about them. */
  saveUnavailable(companyId: string, reason: string, now: Date): void {
    this.db
      .prepare(
        `UPDATE research SET status = 'unavailable', finished_at = ?, reason = ?, findings = NULL
         WHERE company_id = ?`,
      )
      .run(now.toISOString(), reason, companyId);
    // A check that worked earlier still counts.
    if (this.check(companyId)?.status !== "done")
      this.saveCheck(companyId, { reason }, now);
  }

  /** Adds a person, or corrects the one with this name. */
  saveContact(
    companyId: string,
    contact: Pick<Contact, "name" | "title" | "email" | "phone">,
  ): void {
    this.db
      .prepare(
        `
        INSERT INTO contacts (company_id, name, title, email, phone, is_edited)
        VALUES (?, ?, ?, ?, ?, 1)
        ON CONFLICT (company_id, name) DO UPDATE SET
          title = excluded.title, email = excluded.email, phone = excluded.phone,
          is_edited = 1, is_removed = 0`,
      )
      .run(
        companyId,
        contact.name,
        contact.title,
        contact.email,
        contact.phone,
      );
  }

  removeContact(id: string): void {
    this.db.prepare("UPDATE contacts SET is_removed = 1 WHERE id = ?").run(id);
  }

  saveNotes(companyId: string, text: string): void {
    this.db
      .prepare(
        "INSERT INTO notes VALUES (?, ?) ON CONFLICT DO UPDATE SET text = excluded.text",
      )
      .run(companyId, text);
  }

  /** Which companies were emailed since then, once for each email. */
  emailedSince(moment: string): string[] {
    return this.db
      .prepare(
        "SELECT company_id FROM outreach WHERE kind = 'email' AND at >= ?",
      )
      .all(moment)
      .map((row) => row.company_id as string);
  }

  /** Everything that passed between companies and us, oldest first. */
  allTouches(): Touch[] {
    return this.db
      .prepare(
        "SELECT company_id AS companyId, at, kind FROM outreach ORDER BY at",
      )
      .all()
      .map((row) => ({ ...row }) as Touch);
  }

  /** The regions whose businesses are here. */
  regions(): Region[] {
    return this.db
      .prepare(
        `SELECT country, province AS region, count(*) AS businesses, max(seen_at) AS readAt
         FROM companies WHERE province IS NOT NULL AND seen_at <> ''
         GROUP BY country, province ORDER BY country, province`,
      )
      .all()
      .map((row) => ({ ...row }) as Region);
  }

  growth(): Growth {
    const row = this.db.prepare("SELECT * FROM growth_settings").get();
    return {
      isOn: !!row?.is_on,
      roundsPerDay: (row?.rounds_per_day as number) ?? ROUNDS_PER_DAY,
    };
  }

  saveGrowth({ isOn, roundsPerDay }: Growth): void {
    this.db
      .prepare("INSERT OR REPLACE INTO growth_settings VALUES (1, ?, ?)")
      .run(Number(isOn), roundsPerDay);
  }

  /** What the engine did, newest first. */
  rounds(): Round[] {
    return this.db
      .prepare("SELECT * FROM growth_rounds ORDER BY at DESC")
      .all()
      .map(({ is_new_ground, ...row }) => ({
        ...(row as Omit<Round, "isNewGround">),
        isNewGround: !!is_new_ground,
      }));
  }

  saveRound(r: Round): void {
    this.db
      .prepare(
        "INSERT INTO growth_rounds VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .run(
        r.at,
        r.country,
        r.region,
        r.segment,
        r.reason,
        Number(r.isNewGround),
        r.sites,
        r.strong,
        r.people,
        r.picked,
        r.problem,
      );
  }

  /** Every company in at least one list, or with a status. */
  savedCompanies(): Company[] {
    return this.db
      .prepare(
        `
        SELECT * FROM companies WHERE id IN (SELECT company_id FROM list_companies
          UNION SELECT company_id FROM pipeline)
        ORDER BY name COLLATE NOCASE`,
      )
      .all()
      .map(toCompany);
  }

  /** Finds the list with this name, or makes it. */
  createList(name: string, isDaily = false): string {
    this.db
      .prepare(
        `
        INSERT INTO lists (name, is_daily, created_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING`,
      )
      .run(name, Number(isDaily), new Date().toISOString());
    return String(
      this.db.prepare("SELECT id FROM lists WHERE name = ?").get(name)!.id,
    );
  }

  /** Returns how many were added. A daily list stops at its target. */
  addToList(listId: string, companyIds: readonly string[]): number {
    const insert = this.db.prepare(`
      INSERT INTO list_companies (list_id, company_id) SELECT l.id, c.id FROM lists l, companies c
      WHERE l.id = ? AND c.id = ? AND (l.is_daily = 0 OR
        (SELECT count(*) FROM list_companies WHERE list_id = l.id) < ${DAILY_TARGET})
      ON CONFLICT DO NOTHING`);
    let added = 0;
    this.transaction(() => {
      for (const id of companyIds)
        added += Number(insert.run(listId, id).changes);
    });
    return added;
  }

  /** The companies chosen for a personal pitch. */
  top(listId: string): string[] {
    return this.db
      .prepare(
        "SELECT company_id FROM list_companies WHERE list_id = ? AND is_top = 1",
      )
      .all(listId)
      .map((row) => row.company_id as string);
  }

  /**
   * Chooses a company for the top 10, or takes it out. False when the 10 are taken or the
   * company's site refuses marketing email.
   */
  setTop(listId: string, companyId: string, isTop: boolean): boolean {
    if (
      isTop &&
      (this.top(listId).length >= TOP_TARGET ||
        this.summaries()[companyId]?.refusesEmail)
    )
      return false;
    return !!this.db
      .prepare(
        "UPDATE list_companies SET is_top = ? WHERE list_id = ? AND company_id = ?",
      )
      .run(Number(isTop), listId, companyId).changes;
  }

  /** Fills the places left in the top 10 with the best scores. */
  suggestTop(listId: string): void {
    const fits = this.fits();
    const pipelines = this.pipelines();
    const chosen = new Set(this.top(listId));
    const candidates = (this.list(listId)?.companies ?? [])
      .filter(
        ({ id }) =>
          !chosen.has(id) &&
          fits[id]?.score &&
          pipelines[id]?.stage !== "notFit",
      )
      .sort((a, b) => compareFit(fits[a.id], fits[b.id]));
    for (const { id } of candidates) this.setTop(listId, id, true);
  }

  removeFromList(listId: string, companyId: string): void {
    this.db
      .prepare(
        "DELETE FROM list_companies WHERE list_id = ? AND company_id = ?",
      )
      .run(listId, companyId);
  }

  deleteList(id: string): void {
    this.db.prepare("DELETE FROM lists WHERE id = ?").run(id);
  }

  private transaction(work: () => void): void {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      work();
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }
}

function toCompany(row: Record<string, unknown>): Company {
  const {
    id,
    name,
    country,
    segment,
    activity,
    locations,
    phone,
    website,
    email,
    address,
    city,
    province,
    lng,
    lat,
  } = row as Company;
  return {
    id,
    name,
    country,
    segment,
    activity,
    locations,
    phone,
    website,
    email,
    address,
    city,
    province,
    lng,
    lat,
  };
}

function toContact(row: Record<string, unknown>): Contact {
  const { name, title, email, phone } = row as Contact;
  return {
    id: String(row.id),
    companyId: row.company_id as string,
    name,
    title: readable(title),
    email,
    phone,
    sourceUrl: row.source_url as string | null,
    isEdited: !!row.is_edited,
    doNotEmail: !!row.refuses,
  };
}

function toResearch(row: Record<string, unknown>): Research {
  const at = row.finished_at as string;
  switch (row.status) {
    case "done":
      return {
        status: "done",
        at,
        findings: JSON.parse(row.findings as string),
      };
    case "unavailable":
      return { status: "unavailable", at, reason: row.reason as string };
    default:
      return { status: "queued" };
  }
}

function toCheck(row: Record<string, unknown>): Check {
  const at = row.finished_at as string;
  switch (row.status) {
    case "done":
      return {
        status: "done",
        at,
        evidence: JSON.parse(row.evidence as string),
      };
    case "unavailable":
      return { status: "unavailable", at, reason: row.reason as string };
    default:
      return { status: "queued" };
  }
}

const shared = new Store(":memory:");

/** For the preview's own code. */
export const local = () => shared;
/** What the pages import as "@/data/store". */
export const store = async () => shared;
