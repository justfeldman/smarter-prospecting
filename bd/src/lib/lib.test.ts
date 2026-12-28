import assert from "node:assert/strict";
import { test } from "node:test";
import {
  type Company,
  filterCompanies,
  NO_FILTERS,
  sortCompanies,
} from "./company.ts";
import { callListCsv } from "./csv.ts";
import { type Listing, parseListing } from "./directory.ts";
import { industryOf, sizeOf } from "./industries.ts";
import { DAILY_TARGET, Store } from "./store.ts";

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
  const [header, row] = callListCsv([company]).split("\r\n");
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
