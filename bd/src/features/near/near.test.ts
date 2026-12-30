import assert from "node:assert/strict";
import { test } from "node:test";
import type { Company } from "../../data/model.ts";
import {
  closest,
  countriesAt,
  kmBetween,
  kmText,
  placesFor,
} from "./places.ts";

const at = (id: string, more: Partial<Company>): Company => ({
  id,
  name: id,
  country: "AU",
  segment: "store",
  activity: null,
  locations: 1,
  phone: null,
  website: null,
  email: null,
  address: "1 Sample St, Newcastle, NSW 2300",
  city: "Newcastle",
  province: "NSW",
  lat: -32.93,
  lng: 151.78,
  ...more,
});
const ontario = {
  country: "CA" as const,
  province: "ON",
  city: "Newcastle",
  address: "2 Sample St, Newcastle, ON L1B 1C2",
  lat: 43.92,
  lng: -78.59,
};
const ALL = [
  at("a", {}),
  at("b", { address: "9 Sample St, Newcastle, NSW 2282", lat: -32.98 }),
  at("c", ontario),
  at("d", {
    address: "Sample Rd, Newcastle Waters, NT 0862",
    city: "Newcastle Waters",
    province: "NT",
    lat: -17.4,
    lng: 133.4,
  }),
];

test("finds a town, and tells towns of one name apart", () => {
  assert.deepEqual(
    placesFor("newcastle", ALL).map(({ label }) => label),
    ["Newcastle, NSW, Australia", "Newcastle, ON, Canada"],
  );
  assert.equal(
    placesFor("newcastle w", ALL)[0].label,
    "Newcastle Waters, NT, Australia",
  );
  assert.equal(placesFor("Newcastle, on", ALL).length, 1);
  assert.deepEqual(placesFor("Nowhere", ALL), []);
  assert.deepEqual(placesFor(" ", ALL), []);
});

test("one spelling of a town is enough", () => {
  assert.deepEqual(
    placesFor("sydney", [
      at("e", { city: "SYDNEY" }),
      at("f", { city: "Sydney" }),
      at("g", { city: "Sydney", province: null }),
      at("h", { city: "Sydney Olympic Park" }),
    ]).map(({ label }) => label),
    ["Sydney, NSW, Australia"],
  );
});

test("finds a postcode, and only that one", () => {
  assert.deepEqual(placesFor("2282", ALL), [
    { label: "2282 Newcastle, NSW, Australia", lat: -32.98, lng: 151.78 },
  ]);
  assert.equal(placesFor("l1b 9z9", ALL)[0].label, "L1B Newcastle, ON, Canada");
  assert.deepEqual(placesFor("9999", ALL), []);
  const suburb = at("s", { city: "Sampleton" });
  assert.equal(placesFor("2300", [...ALL, suburb]).length, 1);
});

test("nearest first, and nothing from another trip", () => {
  const near = closest({ lat: -32.93, lng: 151.78 }, ALL, 9);
  assert.deepEqual(
    near.map(({ id }) => id),
    ["a", "b"],
  );
  assert.ok(Math.abs(near[1].km - 5.56) < 0.05);
  // Sydney to Melbourne is 713 km in a straight line.
  const km = kmBetween(
    { lat: -33.8688, lng: 151.2093 },
    { lat: -37.8136, lng: 144.9631 },
  );
  assert.ok(Math.abs(km - 713) < 3);
  assert.deepEqual([0.01, 0.42, 5.56, 42.4].map(kmText), [
    "50 m",
    "400 m",
    "5.6 km",
    "42 km",
  ]);
  assert.deepEqual(countriesAt({ lat: -33.9, lng: 151.2 }), ["AU"]);
  assert.deepEqual(countriesAt({ lat: 43.6, lng: -79.4 }), ["CA", "US"]);
});
