import assert from "node:assert/strict";
import { test } from "node:test";
import {
  filterCompanies,
  NO_FILTERS,
  sortCompanies,
} from "../features/map/filters.ts";
import { callListCsv } from "../features/companies/csv.ts";
import { type Listing, parseListing } from "./directory.ts";
import { industryOf, sizeOf } from "../lib/industries.ts";
import { type Company, DAILY_TARGET, type Findings } from "./model.ts";
import { Store } from "./store.ts";

const attributes = {
  BusinessName: "Quillmont  Packaging",
  EmplRange: "20 to 49",
  NAICSCode: 418190,
  NAICSDescription: "Other Wholesaler-Distributors",
  BusinessPhone: "905-555-0101",
  Email: "Orders@quillmont.example",
  WebAddress: "www.quillmont.example",
  StreetAddress: "12 SAMPLE RD E",
  UnitNo: "4",
  PostalCode: "L5T 0A0",
  CHArea: "Northeast EA (West)",
};
const geometry = { x: -79.65, y: 43.63 };

function listing(changes: Partial<typeof attributes> = {}): Listing {
  const result = parseListing({
    attributes: { ...attributes, ...changes },
    geometry,
  });
  assert.ok(result);
  return result;
}

test("reads a directory row", () => {
  const { id, ...rest } = listing();
  assert.match(id, /^[0-9a-f]{16}$/);
  assert.deepEqual(rest, {
    name: "Quillmont Packaging",
    naics: 418190,
    activity: "Other Wholesaler-Distributors",
    staff: "20 to 49",
    phone: "905-555-0101",
    website: "http://www.quillmont.example",
    email: "orders@quillmont.example",
    address: "12 Sample Rd E, Unit 4, Mississauga, ON L5T 0A0",
    area: "Northeast (West)",
    lng: -79.65,
    lat: 43.63,
  });
});

test("leaves out notes, unsafe links and personal email", () => {
  for (const WebAddress of [
    "Manager not in (2024)",
    "www.two words.example",
    "N/A",
    "javascript:alert(1)",
  ]) {
    assert.equal(listing({ WebAddress }).website, null, WebAddress);
  }
  for (const Email of ["owner@gmail.com", "someone@yahoo.ca", "call us"]) {
    assert.equal(listing({ Email }).email, null, Email);
  }
  assert.equal(parseListing({ attributes }), null);
});

test("groups industries and sizes", () => {
  assert.deepEqual(
    [418190, 484110, 561310, 561720, 111110, null].map(industryOf),
    ["wholesale", "transport", "staffing", "office", "other", "other"],
  );
  assert.deepEqual(
    ["1 to 4", "10 to 19", "50 to 99", "1000 plus", null].map(sizeOf),
    ["micro", "small", "large", "huge", "unknown"],
  );
});

test("keeps lists through a new reading of the directory", () => {
  const store = new Store(":memory:");
  const [first, second] = [
    listing(),
    listing({ BusinessName: "Bexwick Tooling" }),
  ];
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
    signals: [],
    news: [],
    refusesEmail: null,
  });
  const names = () => store.contacts(id).map((c) => `${c.name}: ${c.title}`);

  assert.equal(store.queueResearch([id, "unknown"]), 1);
  assert.equal(store.queueResearch([id], true), 0);
  assert.equal(store.queuedForResearch()[0].id, id);
  store.saveFindings(
    id,
    findings([
      person("Sam Peverell", "Sales Manager"),
      person("Dana Whitlock", "Owner"),
      person("Mira Delacourt", "Buyer"),
    ]),
    new Date(),
  );
  assert.deepEqual(names(), [
    "Dana Whitlock: Owner",
    "Sam Peverell: Sales Manager",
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
    listing({ BusinessName: `Company ${n}` }),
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
  const store = new Store(":memory:");
  store.replaceDirectory(
    [
      listing(),
      listing({
        BusinessName: "Bexwick Tooling",
        NAICSCode: 332710,
        BusinessPhone: "",
      }),
      listing({
        BusinessName: "Orrin Logistics",
        NAICSCode: 484110,
        EmplRange: "1 to 4",
        CHArea: "DT Core",
      }),
    ],
    new Date(),
  );
  const all = store.companies();
  const names = (changes: object, saved = new Set<string>()) =>
    filterCompanies(all, { ...NO_FILTERS, ...changes }, saved)
      .map((c) => c.name)
      .toSorted();
  assert.equal(names({}).length, 3);
  assert.deepEqual(
    names({
      industries: new Set(["wholesale", "transport"]),
      sizes: new Set(["medium"]),
    }),
    ["Quillmont Packaging"],
  );
  assert.deepEqual(names({ contacts: new Set(["phone"]) }), [
    "Orrin Logistics",
    "Quillmont Packaging",
  ]);
  assert.deepEqual(names({ areas: new Set(["Downtown Core"]) }), [
    "Orrin Logistics",
  ]);
  assert.deepEqual(names({ search: "sample bex" }), ["Bexwick Tooling"]);
  assert.equal(names({ hideSaved: true }, new Set([all[0].id])).length, 2);
  assert.equal(sortCompanies(all, "contact").at(-1)?.name, "Bexwick Tooling");
});

test("writes a call list NextCall can import", () => {
  const company = {
    ...listing(),
    industry: "wholesale",
    size: "medium",
    name: '=Quill "Q"',
  } as Company;
  const [header, row] = callListCsv([company], {}).split("\r\n");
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
});
