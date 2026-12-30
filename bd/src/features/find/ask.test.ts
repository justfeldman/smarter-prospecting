import assert from "node:assert/strict";
import { test } from "node:test";
import type { Company } from "../../data/model.ts";
import type { Country } from "../../lib/countries.ts";
import { matchesAsk, saysOf, townsOf, understandAsk } from "./ask.ts";

const business = (
  name: string,
  city: string,
  country: Country,
  province: string,
  more: Partial<Company> = {},
): Company => ({
  id: name,
  name,
  country,
  segment: "store",
  activity: "Clothing store",
  locations: 1,
  phone: null,
  website: null,
  email: null,
  address: "",
  city,
  province,
  lng: 0,
  lat: 0,
  ...more,
});
const three = (city: string, country: Country, province: string) =>
  [1, 2, 3].map((n) =>
    business(`${city} ${country} ${n}`, city, country, province),
  );
const towns = townsOf([
  ...three("Perth", "AU", "WA"),
  ...three("St. Catharines", "CA", "ON"),
  ...three("New York", "US", "NY"),
  ...three("Halifax", "CA", "NS"),
  business("Typo", "Med", "CA", "ON"),
]);
const read = (text: string, country: Country = "CA") =>
  understandAsk(text, towns, country);

test("reads kind, town, wishes and country from one sentence", () => {
  const asked = read("Med spas in Perth that advertise, owner known");
  assert.deepEqual(
    [asked.segments, asked.cities, asked.needs, asked.country, asked.words],
    [["medspa"], ["perth"], ["ads", "owner"], "AU", []],
  );
  assert.deepEqual(saysOf(asked), [
    "Med spas and aesthetics",
    "Perth",
    "Australia",
    "Ad tags seen",
    "Owner known",
  ]);
});

test("says what it cannot know instead of ignoring it", () => {
  const asked = read(
    "Property management companies in St Catharines with 5–30 employees",
  );
  assert.equal(asked.notes.length, 1);
  assert.deepEqual(asked.words, ["property", "management"]);
  assert.deepEqual(asked.cities, ["st catharines"]);
});

test("a region can be a name, or a code in capitals", () => {
  assert.deepEqual(read("gyms in WA", "AU").regions, [
    { country: "AU", code: "WA" },
  ]);
  assert.deepEqual(read("gyms in WA", "US").regions, [
    { country: "US", code: "WA" },
  ]);
  // "on" is a word.
  assert.deepEqual(read("shops on instagram").regions, []);
  const state = read("gyms in Western Australia");
  assert.deepEqual(
    [state.regions, state.country],
    [[{ country: "AU", code: "WA" }], "AU"],
  );
  // The town, and not the state around it.
  assert.deepEqual(read("stores in New York").cities, ["new york"]);
  assert.deepEqual(read("stores in New York").regions, []);
});

test("every part must fit, and the rest is looked for in the name and type", () => {
  const asked = read("clothing shops in Halifax with more than 2 locations");
  const good = business("Quillmont", "HALIFAX", "CA", "NS", { locations: 3 });
  assert.ok(matchesAsk(good, asked));
  assert.ok(!matchesAsk({ ...good, locations: 2 }, asked));
  assert.ok(!matchesAsk({ ...good, city: "Perth" }, asked));
  assert.ok(!matchesAsk({ ...good, activity: "Shoe store" }, asked));
  assert.ok(!matchesAsk({ ...good, segment: "agency" }, asked));
});
