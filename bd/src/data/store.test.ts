import assert from "node:assert/strict";
import { startOfDay } from "./today.ts";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { after, test } from "node:test";
import type { Database } from "../../platform/db.ts";
import { MIGRATIONS } from "../../platform/old-file.ts";
import { ensureOrganization } from "../../platform/organizations.ts";
import { CHECK, FULL } from "../../platform/research.ts";
import { memberships } from "../../platform/session.ts";
import { DATABASES, empty } from "../../platform/test-stores.ts";
import { Store as PreviewStore } from "../../preview/store.ts";
import {
  filterCompanies,
  type Fits,
  NO_FILTERS,
  sortCompanies,
} from "../features/map/filters.ts";
import { callListCsv } from "../features/companies/csv.ts";
import { summarise } from "../features/dashboard/summarise.ts";
import { scoreFit } from "../features/fit/score.ts";
import { groupPlaces, type Place } from "./directory.ts";
import { siteOf } from "../lib/sites.ts";
import {
  DAILY_TARGET,
  type Evidence,
  type EvidenceKind,
  type Findings,
} from "./model.ts";
import { Store } from "./app-store.ts";

let count = 0;
function place(changes: Partial<Place> = {}): Place {
  return {
    id: `place-${count++}`,
    name: "Quillmont  Outfitters",
    category: "clothing_store",
    website: "https://www.quillmont.example/en/home?a=1",
    socials: null,
    phone: "+19055550101",
    email: "Orders@quillmont.example",
    street: "12 Sample Rd",
    city: "Halifax",
    region: "CA-NS",
    postcode: "B3H 0A0",
    confidence: 0.9,
    lng: -63.58,
    lat: 44.65,
    ...changes,
  };
}

/** A business with a website of its own, made from its name. */
function listing(name = "Quillmont Outfitters", changes: Partial<Place> = {}) {
  const site = `https://${name.toLowerCase().replace(/\W+/g, "")}.example`;
  return groupPlaces([place({ name, website: site, ...changes })])[0];
}

const seen = (...kinds: EvidenceKind[]): Evidence[] =>
  kinds.map((kind) => ({
    kind,
    quote: kind,
    url: "https://quillmont.example/",
  }));

const url = "https://quillmont.example/team";
const person = (name: string, title: string) => ({
  name,
  title,
  email: null,
  url,
});
const findings = (people: Findings["people"]): Findings => ({
  pages: [url],
  movedTo: null,
  namesCompany: true,
  about: null,
  people,
  emails: [],
  evidence: [],
  news: [],
  refusesEmail: null,
});

test("makes one business of the places that share a website", () => {
  const [business, ...others] = groupPlaces([
    place({ confidence: 0.6, name: "Quillmont Truro", lng: -63.28 }),
    place(),
    place({ lng: -63.5801 }),
    place({ website: "http://stores.quillmont.example/", lng: -64 }),
    place({ website: "https://www.instagram.com/quillmont" }),
    place({ website: null }),
  ]);
  assert.equal(others.length, 0);
  const { id, ...rest } = business;
  assert.match(id, /^[0-9a-f]{16}$/);
  assert.deepEqual(rest, {
    name: "Quillmont Outfitters",
    country: "CA",
    segment: "store",
    activity: "Clothing store",
    locations: 3,
    phone: "905-555-0101",
    website: "http://www.quillmont.example",
    email: "orders@quillmont.example",
    address: "12 Sample Rd, Halifax, NS B3H 0A0",
    city: "Halifax",
    province: "NS",
    lng: -63.58,
    lat: 44.65,
  });
});

test("leaves out personal email and provinces it does not know", () => {
  for (const email of ["owner@gmail.com", "someone@yahoo.ca", "call us"])
    assert.equal(listing(undefined, { email }).email, null, email);
  assert.equal(listing(undefined, { region: "CA-ZZ" }).province, null);
});

/** The same shop as it would be in Australia. */
const australian = (changes: Partial<Place> = {}) =>
  groupPlaces(
    [
      place({
        website: "https://www.quillmont.example",
        phone: "+61255500101",
        city: "Dubbo",
        region: "NSW",
        postcode: "2830",
        lng: 148.6,
        lat: -32.2,
        ...changes,
      }),
    ],
    "AU",
  )[0];

test("drops hidden characters that a database refuses", () => {
  const [business] = groupPlaces([
    place({ name: "Quill\u0000mont", street: "4\u0000 Sample\u0007Rd" }),
  ]);
  assert.equal(business.name, "Quill mont");
  assert.ok(business.address.startsWith("4 Sample Rd"));
});

test("reads Australian states and phone numbers", () => {
  const shop = australian();
  assert.equal(shop.country, "AU");
  assert.equal(shop.address, "12 Sample Rd, Dubbo, NSW 2830");
  assert.equal(shop.province, "NSW");
  assert.equal(australian({ region: "ON" }).province, null);
  for (const [phone, text] of [
    ["+61255500101", "+61 2 5550 0101"],
    ["(02) 5550 0101", "+61 2 5550 0101"],
    ["0491 570 006", "+61 491 570 006"],
    ["+611300975707", "1300 975 707"],
    ["1800 975 707", "1800 975 707"],
    ["13 00 00", "13 00 00"],
    ["555", "555"],
  ])
    assert.equal(australian({ phone }).phone, text, phone);
  // Two countries' shops can share a website and stay two businesses.
  assert.notEqual(
    shop.id,
    groupPlaces([place({ website: "https://quillmont.example" })])[0].id,
  );
  assert.equal(siteOf("https://shop.com.au"), "shop.com.au");
});

test("scores the five questions, and lets an answer win", () => {
  const store = { segment: "store", locations: 3 } as const;
  const good = scoreFit(
    store,
    seen("metaTag", "googleAds", "instagram", "video", "offers", "shop"),
  );
  assert.deepEqual(
    good.criteria.map(({ points }) => points),
    [35, 13, 15, 7, 0],
  );
  assert.equal(good.priority, "high");
  assert.equal(scoreFit(store, seen("shop"), {}, true).criteria[3].points, 12);
  const ruledOut = scoreFit(store, seen("metaTag", "googleAds"), {
    ads: "no",
    capacity: "yes",
  });
  assert.equal(ruledOut.criteria[0].points, 0);
  assert.equal(ruledOut.criteria[4].points, 15);
  // What an agency's own site advertises says little; what it sells says more.
  const agency = { segment: "agency", locations: 1 } as const;
  assert.equal(scoreFit(agency, seen("metaTag", "shop")).score, 0);
  assert.equal(
    scoreFit(agency, seen("paidSocial", "adCreative", "clients")).score,
    56,
  );
  const chain = scoreFit(
    { segment: "store", locations: 80 },
    seen("metaTag", "googleAds"),
  );
  assert.equal(chain.score, 15);
  assert.equal(chain.drawbacks.length, 1);
});

test("preview: moves data saved for one city to the new version", () => {
  const path = join(mkdtempSync(join(tmpdir(), "prospects-")), "old.db");
  const old = new DatabaseSync(path);
  for (const step of MIGRATIONS.slice(0, 2)) old.exec(step);
  old.exec(`PRAGMA user_version = 2;
    INSERT INTO companies VALUES
      ('kept', 'Bexwick', 1, 'Tools', '1 to 4', NULL, NULL, NULL, 'x', 'Dixie', 0, 0, '2026-12-01'),
      ('unused', 'Orrin', 1, 'Tools', '1 to 4', NULL, NULL, NULL, 'x', 'Dixie', 0, 0, '2026-12-01');
    INSERT INTO lists VALUES (1, 'Monday', 0, 'x');
    INSERT INTO list_companies VALUES (1, 'kept');
    INSERT INTO research VALUES ('kept', 'done', 'x', NULL, '{"pages":[],"signals":[1]}');
    INSERT INTO notes VALUES ('kept', 'Call back')`);
  old.close();
  const store = new PreviewStore(path);
  assert.ok(!store.readAt());
  const record = store.record("kept")!;
  assert.equal(record.company.city, "Mississauga");
  assert.equal(record.company.segment, "other");
  assert.equal(record.notes, "Call back");
  assert.deepEqual(record.memberOf, ["1"]);
  assert.deepEqual(record.research, {
    status: "done",
    at: "x",
    findings: { pages: [] },
  });
  assert.equal(store.company("unused"), null);
});

/** The app's store on each kind of database, and the preview's. */
const STORES: [string, () => Promise<Store>][] = DATABASES.map(
  ([name, open]) => {
    let database: Promise<Database> | undefined;
    after(async () => (await database)?.end());
    return [
      name,
      async () => {
        const db = await (database ??= empty(open));
        await db.query("TRUNCATE directory_listings");
        const user = `${crypto.randomUUID()}@platform.example`;
        await ensureOrganization(db, user, user, "Sample User");
        return new Store(db, (await memberships(db, user))[0]);
      },
    ];
  },
);
STORES.push([
  "preview",
  async () => new PreviewStore(":memory:") as unknown as Store,
]);

for (const [name, open] of STORES) {
  test(`${name}: ${"checks, answers, statuses and the top 10"}`, async () => {
    const store = await open();
    const all = Array.from({ length: 13 }, (_, n) => listing(`Company ${n}`));
    await store.replaceDirectory(all, new Date());
    const ids = all.map(({ id }) => id);
    assert.equal(await store.queueChecks([...ids, "unknown"]), 13);
    assert.equal(await store.queueChecks(ids), 0);
    const first = await store.nextInQueue(CHECK);
    assert.equal(first?.id, ids[0]);
    assert.equal((await store.nextInQueue(CHECK, [ids[0]]))?.id, ids[1]);
    for (const [n, id] of ids.entries())
      await store.saveCheck(
        id,
        n === 12
          ? { reason: "The site refused" }
          : { evidence: seen(...(n < 11 ? ["metaTag" as const] : []), "shop") },
        new Date(),
      );
    assert.deepEqual((await store.fits())[ids[12]], {
      status: "unavailable",
      score: null,
      priority: null,
      adTag: false,
      footage: false,
      offers: false,
    });
    // Only a site that could not be read is worth another try.
    assert.equal(await store.queueChecks(ids), 1);

    const before = (await store.fits())[ids[0]].score!;
    await store.saveAnswer(ids[0], "ads", "yes");
    assert.equal((await store.fits())[ids[0]].score, before + 10);
    await store.saveAnswer(ids[0], "ads", null);
    assert.equal((await store.fits())[ids[0]].score, before);

    assert.deepEqual(
      (await store.instagramAccounts()).map(({ companyId }) => companyId),
      [],
    );
    await store.saveCheck(ids[11], { evidence: seen("instagram") }, new Date());
    assert.deepEqual(await store.instagramAccounts(), [
      { companyId: ids[11], account: "instagram", country: "CA" },
    ]);
    const review = {
      account: "quillmont",
      country: "CA",
      followers: 4,
      lastPost: "week",
      verdict: "good",
      note: "Bright pictures",
      at: "2026-12-29T00:00:00.000Z",
    } as const;
    await store.saveInstagram(ids[11], { ...review, verdict: null });
    await store.saveInstagram(ids[11], review);
    assert.deepEqual(await store.instagramReviews(), { [ids[11]]: review });
    assert.deepEqual((await store.record(ids[11]))!.instagram, review);

    await store.saveStage(ids[0], "qualified");
    await store.saveFollowUp(ids[0], "2027-01-04");
    await store.saveStage(ids[0], "ready");
    await store.saveStage(ids[1], "notFit");
    const board = summarise(
      await store.companies(),
      await store.fits(),
      await store.summaries(),
      await store.pipelines(),
    );
    assert.deepEqual(
      [board.total.found, board.total.checked, board.total.adTag],
      [13, 12, 11],
    );
    assert.deepEqual(
      board.followUps.map(({ date, stage }) => [date, stage]),
      [["2027-01-04", "ready"]],
    );
    await store.saveStage(ids[0], null);
    assert.deepEqual(Object.keys(await store.pipelines()), [ids[1]]);

    // Tries count up until they answer, and a booked meeting stays.
    const pipeline = async () => (await store.pipelines())[ids[3]];
    await store.logOutreach(ids[3], "call", "No answer", "2026-12-31", null);
    await store.logOutreach(ids[3], "email", "Hello", "2027-01-04", "role");
    assert.deepEqual(await pipeline(), {
      stage: "contacted",
      followUp: "2027-01-04",
      tries: 2,
      last: "email",
    });
    await store.logOutreach(ids[3], "dm", "Hi", "2027-01-05", null);
    assert.deepEqual(
      [(await pipeline()).tries, (await pipeline()).last],
      [3, "dm"],
    );
    await store.logOutreach(ids[3], "reply", "", "2027-01-05", null);
    assert.equal((await pipeline()).tries, 0);
    assert.equal((await pipeline()).stage, "replied");
    await store.logOutreach(ids[3], "meeting", "", null, null);
    await store.logOutreach(ids[3], "email", "", null, "role");
    assert.equal((await pipeline()).stage, "meeting");
    assert.equal((await store.record(ids[3]))!.outreach.length, 6);
    assert.deepEqual(await store.emailedSince(startOfDay()), [ids[3], ids[3]]);
    assert.deepEqual(await store.emailedSince("2999-01-01T00:00:00Z"), []);

    // A client stays one through an email, keeps a next step, and can go back.
    await store.saveStage(ids[3], "client");
    await store.logOutreach(ids[3], "email", "", "2027-02-01", "known");
    assert.equal((await pipeline()).stage, "client");
    assert.equal((await pipeline()).followUp, "2027-02-01");
    await store.saveFollowUp(ids[3], "2027-02-08");
    assert.equal(
      (await store.record(ids[3]))!.pipeline!.followUp,
      "2027-02-08",
    );
    assert.ok((await store.savedCompanies()).some(({ id }) => id === ids[3]));
    await store.saveStage(ids[3], "meeting");
    assert.equal((await pipeline()).stage, "meeting");
    assert.equal(await store.sender(), null);
    const sender = {
      name: "Kit Sample",
      email: "kit@harrowgate.example",
      business: "Harrowgate Reels",
      address: "1 Sample Street",
    };
    await store.saveSender(sender);
    assert.deepEqual(await store.sender(), sender);

    const list = await store.createList("2026-12-28", true);
    await store.addToList(list, ids);
    await store.queueResearch([ids[2]]);
    await store.saveFindings(
      ids[2],
      {
        ...findings([]),
        evidence: seen("metaTag", "shop"),
        refusesEmail: { text: "No spam", url: "https://quillmont.example/" },
      },
      new Date(),
    );
    assert.equal(await store.setTop(list, ids[2], true), false);
    await store.suggestTop(list);
    const top = await store.top(list);
    assert.equal(top.length, 10);
    assert.ok(!top.includes(ids[2]), "refuses email");
    assert.ok(!top.includes(ids[1]), "ruled out by the user");
    assert.equal(await store.setTop(list, ids[11], true), top.length < 10);
  });

  test(`${name}: ${"keeps lists through a new reading of the directory"}`, async () => {
    const store = await open();
    const [first, second] = [listing(), listing("Bexwick Tooling")];
    await store.replaceDirectory([first, second], new Date("2026-12-01"));
    const id = await store.createList("Monday");
    assert.equal(await store.createList("monday"), id);
    assert.equal(
      await store.addToList(id, [first.id, second.id, "unknown"]),
      2,
    );
    assert.equal(await store.addToList(id, [first.id]), 0);

    await store.replaceDirectory([second], new Date("2027-01-01"));
    assert.deepEqual(
      (await store.companies()).map((c) => c.name),
      ["Bexwick Tooling"],
    );
    assert.equal((await store.list(id))?.companies.length, 2);

    await store.removeFromList(id, first.id);
    assert.deepEqual(await store.memberships(), { [second.id]: [id] });
    await store.deleteList(id);
    assert.deepEqual(
      [await store.lists(), await store.memberships(), await store.list(id)],
      [[], {}, null],
    );
  });

  test(`${name}: keeps countries apart, also when they share a website`, async () => {
    const store = await open();
    const here = groupPlaces([place({ website: "https://quillmont.example" })]);
    const there = australian();
    await store.replaceDirectory(here, new Date("2026-12-02"));
    assert.ok(!(await store.readAt("AU")));
    // Reading one country later does not hide the other.
    await store.replaceDirectory([there], new Date("2026-12-03"));
    const ids = async (country: "CA" | "AU") =>
      (await store.companies(country)).map(({ id }) => id);
    assert.deepEqual(await ids("CA"), [here[0].id]);
    assert.deepEqual(await ids("AU"), [there.id]);
    await store.saveNotes(here[0].id, "Halifax");
    await store.saveNotes(there.id, "Dubbo");
    const record = async (id: string) => (await store.record(id))!;
    assert.equal((await record(here[0].id)).notes, "Halifax");
    const dubbo = await record(there.id);
    assert.equal(dubbo.notes, "Dubbo");
    assert.equal(dubbo.company.country, "AU");
    // The dialling app needs the number as it is; Excel must still not run it.
    assert.match(callListCsv([dubbo.company], {}, {}), /"\+61 2 5550 0101"/);
  });

  test(`${name}: ${"keeps your changes when a company is researched again"}`, async () => {
    const store = await open();
    const company = listing();
    await store.replaceDirectory([company], new Date());
    const { id } = company;
    const names = async () =>
      (await store.contacts()).map((c) => `${c.name}: ${c.title}`);

    assert.equal(await store.queueResearch([id, "unknown"]), 1);
    assert.equal(await store.queueResearch([id], true), 0);
    assert.equal((await store.nextInQueue(FULL))?.id, id);
    await store.saveFindings(
      id,
      findings([
        person("Sam Peverell", "Marketing Manager"),
        person("Dana Whitlock", "Owner"),
        person("Mira Delacourt", "Buyer"),
      ]),
      new Date(),
    );
    assert.deepEqual(await names(), [
      "Dana Whitlock: Owner",
      "Sam Peverell: Marketing Manager",
      "Mira Delacourt: Buyer",
    ]);

    await store.saveContact(id, {
      name: "dana whitlock",
      title: "President",
      email: null,
      phone: "905-555-0102",
    });
    await store.removeContact(
      (await store.contacts()).find((c) => c.name === "Mira Delacourt")!.id,
    );
    assert.equal(await store.queueResearch([id]), 0);
    assert.equal(await store.queueResearch([id], true), 1);
    // Sam has left the site, Mira was removed by the user, and Dana was corrected.
    await store.saveFindings(
      id,
      findings([
        person("Dana Whitlock", "Owner"),
        person("Mira Delacourt", "Buyer"),
      ]),
      new Date(),
    );
    assert.deepEqual(await names(), ["Dana Whitlock: President"]);
    assert.equal((await store.contacts())[0].sourceUrl, url);

    await store.saveUnavailable(
      id,
      "The site could not be reached",
      new Date(),
    );
    await store.saveNotes(id, "Call after lunch");
    const record = (await store.record(id))!;
    assert.equal(record.research?.status, "unavailable");
    assert.equal(record.contacts.length, 1);
    assert.equal(record.notes, "Call after lunch");
    assert.equal((await store.summaries())[id].lead?.phone, "905-555-0102");
  });

  test(`${name}: ${"stops a daily list at its target"}`, async () => {
    const store = await open();
    const many = Array.from({ length: DAILY_TARGET + 5 }, (_, n) =>
      listing(`Company ${n}`),
    );
    await store.replaceDirectory(many, new Date());
    const ids = many.map((c) => c.id);
    const today = await store.createList("2026-12-28", true);
    assert.equal(await store.addToList(today, ids), DAILY_TARGET);
    assert.equal(await store.addToList(today, ids), 0);
    assert.equal(
      await store.addToList(await store.createList("Later"), ids),
      ids.length,
    );
    assert.equal((await store.savedCompanies()).length, ids.length);
    assert.deepEqual(
      (await store.lists()).map((l) => [l.name, l.isDaily]),
      [
        ["Later", false],
        ["2026-12-28", true],
      ],
    );
  });

  test(`${name}: opens a country region by region`, async () => {
    const store = await open();
    const at = (region: string, name: string) =>
      groupPlaces(
        [
          place({
            name,
            website: `https://${name.toLowerCase()}.example`,
            region: `US-${region}`,
          }),
        ],
        "US",
      );
    const day = (n: number) => new Date(Date.UTC(2026, 11, n));
    await store.replaceDirectory(
      [...at("CA", "Quillmont"), ...at("CA", "Varnholt")],
      day(1),
    );
    await store.replaceDirectory(at("FL", "Tallis"), day(2));
    const names = async () =>
      (await store.companies("US")).map(({ name }) => name).sort();
    assert.deepEqual(await names(), ["Quillmont", "Tallis", "Varnholt"]);
    assert.deepEqual(
      (await store.regions()).map(({ country, region, businesses }) => [
        country,
        region,
        businesses,
      ]),
      [
        ["US", "CA", 2],
        ["US", "FL", 1],
      ],
    );
    // A new reading of one state replaces only that state.
    await store.replaceDirectory(at("CA", "Quillmont"), day(3));
    assert.deepEqual(await names(), ["Quillmont", "Tallis"]);
  });

  test(`${name}: keeps the engine's settings, rounds and touches`, async () => {
    const store = await open();
    assert.deepEqual(await store.growth(), { isOn: false, roundsPerDay: 4 });
    await store.saveGrowth({ isOn: true, roundsPerDay: 12 });
    await store.saveGrowth({ isOn: true, roundsPerDay: 1 });
    assert.deepEqual(await store.growth(), { isOn: true, roundsPerDay: 1 });
    const round = (day: number, problem: string | null) => ({
      at: new Date(Date.UTC(2026, 11, day)).toISOString(),
      country: "AU" as const,
      region: "NSW",
      segment: "store" as const,
      reason: "Best outlook.",
      isNewGround: day === 2,
      sites: 200,
      strong: 40,
      people: 9,
      picked: 30,
      problem,
    });
    await store.saveRound(round(1, null));
    await store.saveRound(round(2, "It stopped halfway."));
    assert.deepEqual(await store.rounds(), [
      round(2, "It stopped halfway."),
      round(1, null),
    ]);
    const shop = listing();
    await store.replaceDirectory([shop], new Date());
    await store.logOutreach(shop.id, "email", "Hello", null);
    await store.logOutreach(shop.id, "reply", "Yes", null);
    assert.deepEqual(
      (await store.allTouches()).map(({ companyId, kind }) => [
        companyId,
        kind,
      ]),
      [
        [shop.id, "email"],
        [shop.id, "reply"],
      ],
    );
  });

  test(`${name}: keeps one LinkedIn message for a company, and logs it`, async () => {
    const store = await open();
    const shop = listing();
    await store.replaceDirectory([shop], new Date());
    const message = {
      person: "Dana Whitlock",
      title: "Owner",
      profileUrl: null,
      angle: { text: "A new studio", url: "https://quillmont.example/news" },
      text: "Hi Dana",
      status: "draft" as const,
      at: new Date().toISOString(),
    };
    await store.saveLinkedIn(shop.id, message);
    await store.saveLinkedIn(shop.id, { ...message, status: "approved" });
    assert.deepEqual(await store.linkedIn(), {
      [shop.id]: { ...message, status: "approved" },
    });
    assert.equal((await store.record(shop.id))?.linkedin?.status, "approved");
    await store.logOutreach(shop.id, "linkedin", "Hi Dana", "2027-01-04");
    const pipeline = (await store.pipelines())[shop.id];
    assert.deepEqual(
      [pipeline.stage, pipeline.last, pipeline.tries],
      ["contacted", "linkedin", 1],
    );
    await store.saveLinkedIn(shop.id, null);
    assert.deepEqual(await store.linkedIn(), {});
  });
}

test("filters and sorts", () => {
  const all = [
    listing(),
    listing("Bexwick Aesthetics", { category: "medical_spa", phone: null }),
    listing("Orrin Media", {
      category: "marketing_agency",
      city: "Calgary",
      region: "AB",
    }),
    { ...listing("Tallis Shoes"), locations: 40 },
  ];
  const [store, spa, agency] = all;
  const fits: Fits = {
    [spa.id]: { status: "done", score: 70, priority: "high", adTag: true },
    [agency.id]: {
      status: "unavailable",
      score: null,
      priority: null,
      adTag: false,
    },
  };
  const names = (changes: object, saved = new Set<string>()) =>
    filterCompanies(all, { ...NO_FILTERS, ...changes }, saved, fits, {
      [store.id]: { stage: "qualified", followUp: null, tries: 0, last: null },
    }).map((c) => c.name);
  assert.equal(names({}).length, 4);
  assert.deepEqual(names({ segments: new Set(["medspa"]) }), [spa.name]);
  assert.deepEqual(names({ provinces: new Set(["AB"]) }), [agency.name]);
  assert.deepEqual(names({ reach: new Set(["chain"]) }), ["Tallis Shoes"]);
  assert.deepEqual(names({ fits: new Set(["high"]) }), [spa.name]);
  assert.equal(names({ fits: new Set(["unchecked"]) }).length, 2);
  assert.deepEqual(names({ stages: new Set(["qualified"]) }), [store.name]);
  assert.equal(names({ stages: new Set(["none"]) }).length, 3);
  assert.equal(names({ contacts: new Set(["phone"]) }).length, 3);
  assert.deepEqual(names({ search: "alberta orr" }), [agency.name]);
  assert.equal(names({ hideSaved: true }, new Set([store.id])).length, 3);
  assert.deepEqual(
    sortCompanies(all, "fit", fits).map((c) => c.name),
    [spa.name, store.name, "Tallis Shoes", agency.name],
  );
});

test("writes a call list NextCall can import", () => {
  const company = { ...listing(), name: '=Quill "Q"' };
  const [header, row] = callListCsv(
    [company],
    {},
    {
      [company.id]: {
        status: "done",
        score: 70,
        priority: "high",
        adTag: true,
      },
    },
  ).split("\r\n");
  assert.equal(
    header,
    '\uFEFF"Company","Contact","Title","Phone","Email","Type","Location","Notes"',
  );
  assert.ok(
    row.startsWith(
      `"'=Quill ""Q""","","","905-555-0101","orders@quillmont.example"`,
    ),
    row,
  );
  assert.ok(row.endsWith('"High priority (70), quillmontoutfitters.example"'));
});
