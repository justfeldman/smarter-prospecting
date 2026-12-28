import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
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
import {
  DAILY_TARGET,
  type Evidence,
  type EvidenceKind,
  type Findings,
} from "./model.ts";
import { MIGRATIONS, Store } from "./store.ts";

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

test("moves data saved for one city to the new version", () => {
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
  const store = new Store(path);
  assert.ok(!store.readAt());
  const record = store.record("kept")!;
  assert.equal(record.company.city, "Mississauga");
  assert.equal(record.company.segment, "other");
  assert.equal(record.notes, "Call back");
  assert.deepEqual(record.memberOf, [1]);
  assert.deepEqual(record.research, {
    status: "done",
    at: "x",
    findings: { pages: [] },
  });
  assert.equal(store.company("unused"), null);
});

test("checks, answers, statuses and the top 10", () => {
  const store = new Store(":memory:");
  const all = Array.from({ length: 13 }, (_, n) => listing(`Company ${n}`));
  store.replaceDirectory(all, new Date());
  const ids = all.map(({ id }) => id);
  assert.equal(store.queueChecks([...ids, "unknown"]), 13);
  assert.equal(store.queueChecks(ids), 0);
  assert.equal(store.queuedForCheck().length, 13);
  ids.forEach((id, n) =>
    store.saveCheck(
      id,
      n === 12
        ? { reason: "The site refused" }
        : { evidence: seen(...(n < 11 ? ["metaTag" as const] : []), "shop") },
      new Date(),
    ),
  );
  assert.deepEqual(store.fits()[ids[12]], {
    status: "unavailable",
    score: null,
    priority: null,
    adTag: false,
  });
  // Only a site that could not be read is worth another try.
  assert.equal(store.queueChecks(ids), 1);

  const before = store.fits()[ids[0]].score!;
  store.saveAnswer(ids[0], "ads", "yes");
  assert.equal(store.fits()[ids[0]].score, before + 10);
  store.saveAnswer(ids[0], "ads", null);
  assert.equal(store.fits()[ids[0]].score, before);

  store.saveStage(ids[0], "qualified", new Date());
  store.saveFollowUp(ids[0], "2027-01-04");
  store.saveStage(ids[0], "ready", new Date());
  store.saveStage(ids[1], "notFit", new Date());
  const board = summarise(
    store.companies(),
    store.fits(),
    store.summaries(),
    store.pipelines(),
  );
  assert.deepEqual(
    [board.total.found, board.total.checked, board.total.adTag],
    [13, 12, 11],
  );
  assert.deepEqual(
    board.followUps.map(({ date, stage }) => [date, stage]),
    [["2027-01-04", "ready"]],
  );
  store.saveStage(ids[0], null, new Date());
  assert.deepEqual(Object.keys(store.pipelines()), [ids[1]]);

  const list = store.createList("2026-12-28", new Date(), true);
  store.addToList(list, ids);
  store.queueResearch([ids[2]]);
  store.saveFindings(
    ids[2],
    {
      ...findings([]),
      evidence: seen("metaTag", "shop"),
      refusesEmail: { text: "No spam", url: "https://quillmont.example/" },
    },
    new Date(),
  );
  assert.equal(store.setTop(list, ids[2], true), false);
  store.suggestTop(list);
  const top = store.top(list);
  assert.equal(top.length, 10);
  assert.ok(!top.includes(ids[2]), "refuses email");
  assert.ok(!top.includes(ids[1]), "ruled out by the user");
  assert.equal(store.setTop(list, ids[11], true), top.length < 10);
});

test("keeps lists through a new reading of the directory", () => {
  const store = new Store(":memory:");
  const [first, second] = [listing(), listing("Bexwick Tooling")];
  store.replaceDirectory([first, second], new Date("2026-12-01"));
  const id = store.createList("Monday", new Date());
  assert.equal(store.createList("monday", new Date()), id);
  assert.equal(store.addToList(id, [first.id, second.id, "unknown"]), 2);
  assert.equal(store.addToList(id, [first.id]), 0);

  store.replaceDirectory([second], new Date("2027-01-01"));
  assert.deepEqual(
    store.companies().map((c) => c.name),
    ["Bexwick Tooling"],
  );
  assert.equal(store.list(id)?.companies.length, 2);

  store.removeFromList(id, first.id);
  assert.deepEqual(store.memberships(), { [second.id]: [id] });
  store.deleteList(id);
  assert.deepEqual(
    [store.lists(), store.memberships(), store.list(id)],
    [[], {}, null],
  );
});

test("keeps your changes when a company is researched again", () => {
  const store = new Store(":memory:");
  const company = listing();
  store.replaceDirectory([company], new Date());
  const { id } = company;
  const names = () => store.contacts(id).map((c) => `${c.name}: ${c.title}`);

  assert.equal(store.queueResearch([id, "unknown"]), 1);
  assert.equal(store.queueResearch([id], true), 0);
  assert.equal(store.queuedForResearch()[0].id, id);
  store.saveFindings(
    id,
    findings([
      person("Sam Peverell", "Marketing Manager"),
      person("Dana Whitlock", "Owner"),
      person("Mira Delacourt", "Buyer"),
    ]),
    new Date(),
  );
  assert.deepEqual(names(), [
    "Dana Whitlock: Owner",
    "Sam Peverell: Marketing Manager",
    "Mira Delacourt: Buyer",
  ]);

  store.saveContact(id, {
    name: "dana whitlock",
    title: "President",
    email: null,
    phone: "905-555-0102",
  });
  store.removeContact(
    store.contacts(id).find((c) => c.name === "Mira Delacourt")!.id,
  );
  assert.equal(store.queueResearch([id]), 0);
  assert.equal(store.queueResearch([id], true), 1);
  // Sam has left the site, Mira was removed by the user, and Dana was corrected.
  store.saveFindings(
    id,
    findings([
      person("Dana Whitlock", "Owner"),
      person("Mira Delacourt", "Buyer"),
    ]),
    new Date(),
  );
  assert.deepEqual(names(), ["Dana Whitlock: President"]);
  assert.equal(store.contacts(id)[0].sourceUrl, url);

  store.saveUnavailable(id, "The site could not be reached", new Date());
  store.saveNotes(id, "Call after lunch");
  const record = store.record(id)!;
  assert.equal(record.research?.status, "unavailable");
  assert.equal(record.contacts.length, 1);
  assert.equal(record.notes, "Call after lunch");
  assert.equal(store.summaries()[id].lead?.phone, "905-555-0102");
});

test("stops a daily list at its target", () => {
  const store = new Store(":memory:");
  const many = Array.from({ length: DAILY_TARGET + 5 }, (_, n) =>
    listing(`Company ${n}`),
  );
  store.replaceDirectory(many, new Date());
  const ids = many.map((c) => c.id);
  const today = store.createList("2026-12-28", new Date(), true);
  assert.equal(store.addToList(today, ids), DAILY_TARGET);
  assert.equal(store.addToList(today, ids), 0);
  assert.equal(
    store.addToList(store.createList("Later", new Date()), ids),
    ids.length,
  );
  assert.equal(store.savedCompanies().length, ids.length);
  assert.deepEqual(
    store.lists().map((l) => [l.name, l.isDaily]),
    [
      ["Later", false],
      ["2026-12-28", true],
    ],
  );
});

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
      [store.id]: { stage: "qualified", followUp: null },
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
