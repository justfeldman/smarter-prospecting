import assert from "node:assert/strict";
import { test } from "node:test";
import type {
  Company,
  FitSummary,
  Pipeline,
  Round,
  Touch,
} from "../../data/model.ts";
import type { Country } from "../../lib/countries.ts";
import type { Segment } from "../../lib/segments.ts";
import {
  byTry,
  contactTrends,
  decide,
  likeliestFirst,
  outcomes,
  pickUnread,
  rankAreas,
  siteTrends,
} from "./learn.ts";

const NOW = "2026-12-29T00:00:00.000Z";
const LONG_AGO = "2026-12-01T00:00:00.000Z";

const company = (
  id: string,
  segment: Segment = "store",
  province = "NSW",
  country: Country = "AU",
  more: Partial<Company> = {},
): Company => ({
  id,
  name: `Sample ${id}`,
  country,
  segment,
  activity: "Shoe store",
  locations: 1,
  phone: null,
  website: `http://${id}.example`,
  email: null,
  address: "",
  city: null,
  province,
  lng: 0,
  lat: 0,
  ...more,
});
const many = (prefix: string, count: number, ...rest: [Segment, string]) =>
  Array.from({ length: count }, (_, i) => company(`${prefix}${i}`, ...rest));
const fit = (priority: "high" | "low"): FitSummary => ({
  status: "done",
  score: priority === "high" ? 80 : 10,
  priority,
  adTag: false,
});
const touch = (companyId: string, kind: Touch["kind"], at = LONG_AGO) => ({
  companyId,
  kind,
  at,
});
const stage = (value: Pipeline["stage"]): Pipeline => ({
  stage: value,
  followUp: null,
  tries: 0,
  last: null,
});

test("tells interest, refusal, silence and too recent apart", () => {
  const ids = ["asked", "refused", "silent", "fresh", "came", "never"];
  const found = outcomes(
    ids.map((id) => company(id)),
    [
      touch("asked", "email"),
      touch("asked", "email"),
      touch("asked", "reply"),
      touch("refused", "email"),
      touch("refused", "reply"),
      touch("silent", "call"),
      touch("fresh", "email", "2026-12-27T00:00:00.000Z"),
      touch("came", "reply"),
      touch("came", "email"),
    ],
    {
      asked: stage("replied"),
      refused: stage("notFit"),
      silent: stage("contacted"),
      fresh: stage("contacted"),
    },
    NOW,
  );
  assert.deepEqual(
    found.map(({ company: { id }, answer, tries }) => [id, answer, tries]),
    [
      ["asked", "interested", 2],
      ["refused", "no", 1],
      ["silent", "none", 1],
      ["fresh", "waiting", 1],
    ],
  );
  assert.deepEqual(byTry(found), [
    { good: 0, all: 3 },
    { good: 1, all: 1 },
  ]);
});

/** `good` of `all` in each group answered. */
const campaign = (groups: [Segment, number, number][]) => {
  const companies = groups.flatMap(([segment, , all]) =>
    many(segment, all, segment, "NSW"),
  );
  const interested = new Set(
    groups.flatMap(([segment, good]) =>
      Array.from({ length: good }, (_, i) => `${segment}${i}`),
    ),
  );
  return outcomes(
    companies,
    companies.flatMap(({ id }) => [
      touch(id, "email"),
      ...(interested.has(id) ? [touch(id, "reply")] : []),
    ]),
    {},
    NOW,
  );
};

test("names a trend only when there is enough to go on", () => {
  const typeOf = (results: ReturnType<typeof campaign>) =>
    contactTrends(results, new Map(), {})
      .filter(({ trait }) => trait === "Type of business")
      .map(({ value, verdict }) => [value, verdict]);
  assert.deepEqual(
    typeOf(
      campaign([
        ["medspa", 3, 5],
        ["store", 0, 40],
      ]),
    ),
    [
      ["Med spas and aesthetics", "early"],
      ["Online stores and brands", "early"],
    ],
  );
  assert.deepEqual(
    typeOf(
      campaign([
        ["medspa", 20, 60],
        ["store", 2, 100],
      ]),
    ),
    [
      ["Med spas and aesthetics", "better"],
      ["Online stores and brands", "worse"],
    ],
  );
  assert.deepEqual(
    typeOf(
      campaign([
        ["medspa", 4, 50],
        ["store", 3, 50],
      ]),
    ).map(([, verdict]) => verdict),
    ["same", "same"],
  );
});

test("answers change where it looks and whom it writes to first", () => {
  const unread = [
    ...many("s", 300, "store", "VIC"),
    ...many("m", 300, "medspa", "VIC"),
  ];
  const regions = [
    { country: "AU" as const, region: "VIC", businesses: 600, readAt: NOW },
  ];
  // Websites alone favour the stores.
  const read = [
    ...many("rs", 100, "store", "NSW"),
    ...many("rm", 100, "medspa", "NSW"),
  ];
  const fits = Object.fromEntries(
    read.map(({ id }, index) => [
      id,
      fit(index < 40 || (index >= 100 && index < 120) ? "high" : "low"),
    ]),
  );
  const all = [...unread, ...read];
  const before = rankAreas(all, regions, fits, []);
  assert.equal(before[0].segment, "store");
  const results = campaign([
    ["store", 1, 100],
    ["medspa", 25, 100],
  ]);
  const after = rankAreas(all, regions, fits, results);
  assert.equal(after[0].segment, "medspa");
  assert.deepEqual(
    likeliestFirst([company("a"), company("b", "medspa")], results).map(
      ({ id }) => id,
    ),
    ["b", "a"],
  );
  assert.deepEqual(
    likeliestFirst([company("a"), company("b", "medspa")], []).map(
      ({ id }) => id,
    ),
    ["a", "b"],
  );
});

test("goes to new ground every fourth round, and opens states one by one", () => {
  const regions = [
    { country: "AU" as const, region: "NSW", businesses: 10, readAt: NOW },
  ];
  const companies = [
    ...many("s", 10, "store", "NSW"),
    ...many("m", 10, "medspa", "NSW"),
    ...many("f", 10, "fitness", "NSW"),
  ];
  // Somebody has read a website in each part of the open region.
  const fits = { s0: fit("high"), m0: fit("low"), f0: fit("low") };
  const areas = rankAreas(companies, regions, fits, []);
  assert.deepEqual(
    [...new Set(areas.filter((a) => !a.isOpen).map((a) => a.region))],
    ["CA"],
  );
  const usual = { isNewGround: false, problem: null };
  const failed = { isNewGround: true, problem: "It stopped halfway." };
  assert.equal(decide(areas, [usual, usual])!.area.region, "NSW");
  const fourth = decide(areas, [usual, usual, usual])!;
  assert.deepEqual(
    [fourth.isNewGround, fourth.area.country, fourth.area.region],
    [true, "US", "CA"],
  );
  assert.equal(
    decide(areas, [{ ...usual, isNewGround: true }, usual, usual, usual])!
      .isNewGround,
    false,
  );
  // Something that failed is tried again, after another round.
  const after = (...rounds: (typeof failed | typeof usual)[]) =>
    decide(areas, [...rounds, failed, usual, usual, usual])!.isNewGround;
  assert.equal(after(), false);
  assert.equal(after(usual), true);
  assert.equal(decide([], []), null);
});

test("leaves an area when its latest round found little", () => {
  const regions = ["NSW", "VIC"].map((region) => ({
    country: "AU" as const,
    region,
    businesses: 200,
    readAt: NOW,
  }));
  const companies = [
    ...many("n", 200, "store", "NSW"),
    ...many("v", 200, "store", "VIC"),
  ];
  const fits = Object.fromEntries(
    companies.flatMap(({ id }, i) => {
      const nth = i % 200;
      const strong = nth < (i < 200 ? 40 : 30);
      return nth < 100 ? [[id, fit(strong ? "high" : "low")]] : [];
    }),
  );
  const best = (rounds: Round[]) =>
    rankAreas(companies, regions, fits, [], rounds)[0].region;
  const round = {
    at: NOW,
    country: "AU",
    region: "NSW",
    segment: "store",
    sites: 100,
    strong: 5,
    problem: null,
  } as Round;
  assert.equal(best([]), "NSW");
  assert.equal(best([round]), "VIC");
  assert.equal(best([{ ...round, strong: 45 }, round]), "NSW");
  // A round that read next to nothing says nothing.
  assert.equal(best([{ ...round, sites: 3, strong: 0 }]), "NSW");
});

test("reads the likeliest websites first and leaves chains and read ones", () => {
  const shoes = many("shoe", 60, "store", "NSW");
  const toys = many("toy", 60, "store", "NSW").map((c) => ({
    ...c,
    activity: "Toy store",
  }));
  const fits = Object.fromEntries([
    ...shoes.slice(0, 40).map(({ id }) => [id, fit("low")]),
    ...toys.slice(0, 40).map(({ id }) => [id, fit("high")]),
  ]);
  const chain = company("chain", "store", "NSW", "AU", { locations: 80 });
  const withEmail = company("mail", "store", "NSW", "AU", {
    email: "hi@mail.example",
  });
  const area = { country: "AU", region: "NSW", segment: "store" } as const;
  const picked = pickUnread(
    [...shoes, chain, ...toys, withEmail],
    area,
    fits,
    15,
  );
  assert.equal(picked[0].id, "mail");
  assert.ok(picked.slice(1).every(({ id }) => /^toy[45]\d$/.test(id)));
  const [best] = siteTrends([...shoes, ...toys], fits);
  assert.deepEqual([best.good, best.all], [40, 80]);
});
