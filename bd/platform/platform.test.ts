/** Needs PLATFORM_TEST_DATABASE_URL, a scratch database that is emptied first. */
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import type pg from "pg";
import { Store } from "../src/data/store.ts";
import {
  createCompany,
  getCompany,
  listCompanies,
  updateCompany,
} from "./companies.ts";
import { createContact, listContacts, updateContact } from "./contacts.ts";
import { connect } from "./db.ts";
import type { ApiError } from "./errors.ts";
import { body, handle } from "./http.ts";
import { importProspectMap } from "./import-prospect-map.ts";
import { down, up } from "./migrate.ts";
import {
  addEntry,
  createList,
  getDailyList,
  getList,
  removeEntry,
  updateEntry,
} from "./prospect-lists.ts";
import {
  CompanyCreate,
  CompanyDetail,
  CompanyPage,
  CompanyQuery,
  CompanyUpdate,
  Contact,
  ContactCreate,
  ContactUpdate,
  ProspectList,
} from "./schemas.ts";
import { SAMPLE, seed } from "./seed.ts";
import type { Session } from "./session.ts";

const url = process.env.PLATFORM_TEST_DATABASE_URL;

describe(
  "platform",
  { skip: url ? false : "PLATFORM_TEST_DATABASE_URL is not set" },
  () => {
    let pool: pg.Pool;
    let ours: Session;
    let theirs: Session;

    const count = async (table: string, where = "true") =>
      (
        await pool.query(
          `SELECT count(*)::int AS n FROM ${table} WHERE ${where}`,
        )
      ).rows[0].n as number;
    const member = async (name: string): Promise<Session> => {
      const { rows } = await pool.query(
        `WITH o AS (INSERT INTO organizations (name) VALUES ($1) RETURNING id),
           u AS (INSERT INTO users (email, name) VALUES ($2, $1) RETURNING id)
         INSERT INTO organization_members (organization_id, user_id, role)
         SELECT o.id, u.id, 'owner' FROM o, u
         RETURNING organization_id AS "organizationId", user_id AS "userId", role`,
        [name, `${name}@platform.example`],
      );
      return rows[0];
    };
    const company = (session: Session, name: string, more: object = {}) =>
      createCompany(pool, session, CompanyCreate.parse({ name, ...more }));
    const code = (expected: string) => (error: ApiError) =>
      error.code === expected || assert.fail(`${error.code ?? error.stack}`);

    before(async () => {
      pool = connect(url);
      await down(pool, true);
      const all = await up(pool);
      assert.deepEqual(await down(pool), all.toReversed());
      await up(pool);
      ours = await member("ours");
      theirs = await member("theirs");
    });
    after(() => pool.end());

    test("migrations run once, protect data, and keep every table in an organization", async () => {
      assert.deepEqual(await up(pool), []);
      await assert.rejects(down(pool), /delete everything/);
      const { rows } = await pool.query(
        `SELECT t.table_name FROM information_schema.tables t
         WHERE t.table_schema = 'public' AND t.table_type = 'BASE TABLE'
           AND NOT EXISTS (SELECT 1 FROM information_schema.columns c
             WHERE c.table_name = t.table_name AND c.table_schema = 'public'
               AND c.column_name = 'organization_id')
         ORDER BY 1`,
      );
      assert.deepEqual(
        rows.map((row) => row.table_name),
        ["organizations", "schema_migrations", "users"],
        "every other table belongs to an organization",
      );
    });

    test("one organization cannot see or touch another's records", async () => {
      const mine = await company(ours, "Quillmont Outfitters", {
        website: "https://quillmont.example",
      });
      const person = await createContact(
        pool,
        ours,
        mine.id,
        ContactCreate.parse({ name: "Dana Sample", source: "Met at a show" }),
      );
      const list = await createList(pool, ours, {
        type: "custom",
        name: "Mine",
      });
      await addEntry(pool, ours, list.id, entry(mine.id));
      const other = await company(theirs, "Quillmont Outfitters", {
        website: "https://quillmont.example",
      });
      const page = await listCompanies(
        pool,
        theirs,
        CompanyQuery.parse({ search: "quillmont" }),
      );
      assert.deepEqual(
        page.items.map(({ id }) => id),
        [other.id],
      );
      const gone = code("not_found");
      await assert.rejects(getCompany(pool, theirs, mine.id), gone);
      await assert.rejects(
        updateCompany(pool, theirs, mine.id, { name: "Taken" }),
        gone,
      );
      await assert.rejects(listContacts(pool, theirs, mine.id), gone);
      await assert.rejects(
        createContact(
          pool,
          theirs,
          mine.id,
          ContactCreate.parse({ name: "X", source: "Y" }),
        ),
        gone,
      );
      await assert.rejects(
        updateContact(pool, theirs, person.id, { name: "Taken" }),
        gone,
      );
      await assert.rejects(getList(pool, theirs, list.id), gone);
      await assert.rejects(
        addEntry(pool, theirs, list.id, entry(other.id)),
        gone,
      );
      await assert.rejects(removeEntry(pool, theirs, list.id, mine.id), gone);
      const own = await createList(pool, theirs, {
        type: "custom",
        name: "Mine",
      });
      await assert.rejects(
        addEntry(pool, theirs, own.id, entry(mine.id)),
        gone,
      );
      assert.equal((await getCompany(pool, ours, mine.id)).name, mine.name);
      // The database refuses it too, whatever the code does.
      await assert.rejects(
        pool.query(
          `INSERT INTO prospect_list_entries (organization_id, prospect_list_id, company_id)
           VALUES ($1, $2, $3)`,
          [theirs.organizationId, own.id, mine.id],
        ),
        /foreign key/,
      );
    });

    test("a company keeps its record from prospect to client", async () => {
      const { id } = await company(ours, "Brackley Skin Studio", {
        relationship: { kind: "prospect", status: "new" },
      });
      await createContact(
        pool,
        ours,
        id,
        ContactCreate.parse({ name: "Dana Sample", source: "Their website" }),
      );
      const set = (relationship: object) =>
        updateCompany(pool, ours, id, CompanyUpdate.parse({ relationship }));
      await set({
        kind: "prospect",
        status: "contacted",
        nextStepOn: "2027-01-04",
      });
      const kept = await set({ kind: "prospect", status: "replied" });
      assert.equal(kept.relationships[0].nextStepOn, "2027-01-04");
      await set({ kind: "prospect", status: "won" });
      await set({ kind: "client", status: "active" });
      const after = await set({ kind: "prospect", status: "new" });
      assert.equal(after.id, id);
      assert.equal(after.contacts.length, 1);
      assert.deepEqual(
        after.relationships.map((r) => [r.kind, r.status, !!r.endedOn]),
        [
          ["prospect", "won", true],
          ["client", "active", false],
          ["prospect", "new", false],
        ],
      );
      assert.equal(
        await count(
          "activities",
          `company_id = '${id}' AND type = 'status_change'`,
        ),
        6,
      );
    });

    test("the same website is the same company, and removing one only hides it", async () => {
      const first = await company(ours, "Harrowgate Cycles", {
        website: "https://www.harrowgate.example/shop",
      });
      await assert.rejects(
        company(ours, "Harrowgate", { website: "http://harrowgate.example" }),
        (error: ApiError) =>
          error.code === "company_exists" &&
          error.details.companyId === first.id,
      );
      const facebook = { website: "https://www.facebook.com/some-page" };
      await company(ours, "Page One", facebook);
      await company(ours, "Page Two", facebook);
      await updateCompany(pool, ours, first.id, { deleted: true });
      const search = CompanyQuery.parse({ search: "harrowgate" });
      assert.equal((await listCompanies(pool, ours, search)).total, 0);
      assert.ok((await getCompany(pool, ours, first.id)).deletedAt);
      await updateCompany(pool, ours, first.id, { deleted: false });
      assert.equal((await listCompanies(pool, ours, search)).total, 1);
      assert.deepEqual(CompanyUpdate.parse({ name: "New" }), { name: "New" });
      const percent = CompanyQuery.parse({ search: "%" });
      assert.equal((await listCompanies(pool, ours, percent)).total, 0);
    });

    test("contacts carry their evidence and never a verdict", async () => {
      const { id } = await company(ours, "Tamsworth Creative");
      const add = (name: string, more: object) =>
        createContact(
          pool,
          ours,
          id,
          ContactCreate.parse({ name, source: "Their website", ...more }),
        );
      const published = await add("Alex Placeholder", {
        email: "Info@tamsworth.example",
        caslBasis: "published_address_unverified",
      });
      assert.equal(published.email, "info@tamsworth.example");
      assert.equal(published.suppressed, false);
      assert.ok(
        !Object.keys(published).some((key) => /^can|emailable/i.test(key)),
      );
      await assert.rejects(
        add("Kim Placeholder", { caslBasis: "express_consent" }),
        code("evidence_missing"),
      );
      await assert.rejects(add("ALEX placeholder", {}), code("contact_exists"));

      // One person says no, and the shared address is off limits for everybody.
      const elsewhere = await company(ours, "Tamsworth Two");
      const twin = await createContact(
        pool,
        ours,
        elsewhere.id,
        ContactCreate.parse({
          name: "Sam Placeholder",
          email: "info@tamsworth.example",
          source: "Business card",
        }),
      );
      await updateContact(
        pool,
        ours,
        published.id,
        ContactUpdate.parse({ unsubscribedAt: "2026-12-01T10:00:00Z" }),
      );
      const [other] = await listContacts(pool, ours, elsewhere.id);
      assert.equal(other.id, twin.id);
      assert.equal(other.suppressed, true);
      const undone = await updateContact(
        pool,
        ours,
        twin.id,
        ContactUpdate.parse({ suppressed: false }),
      );
      assert.equal(undone.suppressed, true, "nothing takes an address off");
      await updateContact(pool, ours, twin.id, { deleted: true });
      assert.deepEqual(await listContacts(pool, ours, elsewhere.id), []);
    });

    test("a daily list stops at 100 companies and 10 top picks", async () => {
      const daily = { type: "daily", listDate: "2027-02-01" } as const;
      const list = await createList(pool, ours, daily);
      assert.equal((await createList(pool, ours, daily)).id, list.id);
      const ids: string[] = [];
      for (let i = 0; i < 102; i++)
        ids.push((await company(ours, `Day Company ${i}`)).id);
      for (const [i, id] of ids.slice(0, 99).entries())
        await addEntry(pool, ours, list.id, entry(id, i < 9));
      await assert.rejects(
        addEntry(pool, ours, list.id, entry(ids[0])),
        code("already_in_list"),
      );
      // Two at the same time for the last place.
      const race = await Promise.allSettled(
        ids
          .slice(99, 101)
          .map((id) => addEntry(pool, ours, list.id, entry(id))),
      );
      assert.deepEqual(race.map((r) => r.status).sort(), [
        "fulfilled",
        "rejected",
      ]);
      await assert.rejects(
        addEntry(pool, ours, list.id, entry(ids[101])),
        code("list_full"),
      );
      const top = (id: string, isTop10Selected = true) =>
        updateEntry(pool, ours, list.id, id, { isTop10Selected, rank: null });
      await top(ids[20]);
      await assert.rejects(top(ids[21]), code("top_full"));
      await removeEntry(pool, ours, list.id, ids[20]);
      await top(ids[21]);
      const full = await addEntry(pool, ours, list.id, entry(ids[20]));
      assert.equal(full.entries.length, 100);
      assert.equal(full.entries.filter((e) => e.isTop10Selected).length, 10);
      ProspectList.parse(await getDailyList(pool, ours, "2027-02-01"));
    });

    test("the seed runs twice and shows the rules", async () => {
      await seed(pool);
      const before = await count("companies");
      await seed(pool);
      assert.equal(await count("companies"), before);
      const { rows } = await pool.query(
        `SELECT m.organization_id AS "organizationId", m.user_id AS "userId", m.role
         FROM organization_members m JOIN organizations o ON o.id = m.organization_id
         WHERE o.name = $1`,
        [SAMPLE.organization],
      );
      const list = await getDailyList(pool, rows[0], SAMPLE.day);
      assert.equal(list.entries.length, 100);
      const extra = await company(rows[0], "One Too Many");
      await assert.rejects(
        addEntry(pool, rows[0], list.id, entry(extra.id)),
        code("list_full"),
      );
      const { entries } = await createList(pool, rows[0], {
        type: "custom",
        name: SAMPLE.customList,
      });
      const shared = await getCompany(pool, rows[0], entries[0].company.id);
      assert.equal(shared.lists.length, 2);
    });

    test("routes answer only a known user on this computer", async () => {
      process.env.PLATFORM_DATABASE_URL = url;
      const ask = async (headers: Record<string, string> = {}) => {
        const response = await handle(
          new Request("http://localhost:3100/api/platform/companies", {
            headers: { host: "localhost:3100", ...headers },
          }),
          ({ pool, session }) =>
            listCompanies(pool, session, CompanyQuery.parse({})),
        );
        return [response.status, await response.json()] as const;
      };
      delete process.env.PLATFORM_LOCAL_USER;
      assert.equal((await ask())[0], 401);
      process.env.PLATFORM_LOCAL_USER = "stranger@platform.example";
      assert.equal((await ask())[0], 403);
      process.env.PLATFORM_LOCAL_USER = "ours@platform.example";
      assert.equal((await ask({ host: "platform.example" }))[0], 403);
      assert.equal((await ask({ origin: "https://evil.example" }))[0], 403);
      assert.equal(
        (await ask({ "x-organization-id": theirs.organizationId }))[0],
        403,
      );
      const [status, page] = await ask();
      assert.equal(status, 200);
      CompanyPage.parse(page);
      // What goes over the wire has the shape that the schemas promise.
      const { rows } = await pool.query(
        "SELECT company_id FROM contacts WHERE organization_id = $1 LIMIT 1",
        [ours.organizationId],
      );
      const detail = await getCompany(pool, ours, rows[0].company_id);
      CompanyDetail.parse(JSON.parse(JSON.stringify(detail)));
      Contact.parse(detail.contacts[0]);
      const sent = await handle(
        new Request("http://localhost/", {
          method: "POST",
          headers: { host: "localhost", "content-type": "application/json" },
          body: JSON.stringify({ name: "", canEmail: true }),
        }),
        ({ request }) => body(request, CompanyCreate),
      );
      assert.equal(sent.status, 422);
      await (globalThis as { platformPool?: pg.Pool }).platformPool?.end();
    });

    test("the import from Prospect Map repeats safely and respects people", async () => {
      const file = join(mkdtempSync(join(tmpdir(), "platform-")), "map.db");
      const map = new Store(file);
      const now = new Date("2026-12-20T10:00:00Z");
      const listing = (id: string, site: string) => ({
        id,
        name: `Company ${id}`,
        segment: "store" as const,
        activity: "Clothing store",
        locations: 1,
        phone: "905-555-0101",
        website: `http://${site}`,
        email: `hello@${site}`,
        address: "12 Sample Rd",
        city: "Halifax",
        province: "NS",
        lng: -63.5,
        lat: 44.6,
      });
      map.replaceDirectory(
        ["read", "picked", "untouched", "blocked"].map((id) =>
          listing(id, `${id}.example`),
        ),
        now,
      );
      map.queueResearch(["read"]);
      const quote = {
        text: "No unsolicited email",
        url: "https://read.example/",
      };
      map.saveFindings(
        "read",
        {
          pages: [quote.url],
          movedTo: null,
          namesCompany: true,
          about: { text: "We make coats", url: quote.url },
          people: [
            {
              name: "Dana Sample",
              title: "Owner",
              email: "dana@read.example",
              url: quote.url,
            },
          ],
          emails: [{ address: "shop@read.example", url: quote.url }],
          evidence: [{ kind: "metaTag", quote: "fbq('init')", url: quote.url }],
          news: [],
          refusesEmail: quote,
        },
        now,
      );
      map.saveCheck("blocked", { reason: "The site refused" }, now);
      const day = map.createList("2026-12-20", now, true);
      map.addToList(day, ["picked"]);
      map.saveStage("picked", "notFit", now);
      map.saveAnswer("picked", "ads", "no");
      map.saveNotes("picked", "Closed for winter");

      const run = () =>
        importProspectMap(pool, file, "Imported", "ours@platform.example");
      assert.deepEqual(
        await run(),
        { added: 2 },
        "only what was read or picked",
      );
      const tables = [
        "companies",
        "contacts",
        "facts",
        "research_runs",
        "activities",
        "company_relationships",
        "prospect_list_entries",
        "email_suppressions",
      ];
      const counts = () => Promise.all(tables.map((table) => count(table)));
      const before = await counts();
      assert.deepEqual(await run(), { added: 0 });
      assert.deepEqual(await counts(), before);

      const { rows } = await pool.query(
        `SELECT o.id AS "organizationId", u.id AS "userId", 'owner' AS role
         FROM organizations o, users u
         WHERE o.name = 'Imported' AND u.email = 'ours@platform.example'`,
      );
      const session = rows[0] as Session;
      const find = async (search: string) =>
        getCompany(
          pool,
          session,
          (await listCompanies(pool, session, CompanyQuery.parse({ search })))
            .items[0].id,
        );
      const read = await find("company read");
      assert.equal(read.relationships.length, 0, "read is not yet a prospect");
      const [person] = read.contacts;
      assert.equal(person.caslBasis, "published_address_unverified");
      assert.equal(person.caslEvidenceUrl, quote.url);
      assert.equal(person.suppressed, true, "their site refuses email");
      assert.equal(
        (await find("company picked")).relationships[0].status,
        "not_a_fit",
      );

      await updateContact(pool, session, person.id, { deleted: true });
      await updateCompany(pool, session, read.id, { phone: "902-555-0199" });
      await run();
      const again = await find("company read");
      assert.deepEqual(again.contacts, [], "a removed person stays removed");
      assert.equal(again.phone, "902-555-0199");
      await assert.rejects(
        pool.query(
          `INSERT INTO facts (organization_id, company_id, kind, origin, content)
           VALUES ($1, $2, 'about', 'source', 'No address')`,
          [session.organizationId, read.id],
        ),
        /source_needs_address/,
      );
    });
  },
);

const entry = (companyId: string, isTop10Selected = false) => ({
  companyId,
  isTop10Selected,
  rank: null,
});
