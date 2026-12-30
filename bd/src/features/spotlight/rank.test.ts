import assert from "node:assert/strict";
import { test } from "node:test";
import type { Company, Contact, FitSummary } from "../../data/model.ts";
import type { NewsItem } from "../news/suggest.ts";
import { type Known, spotlight } from "./rank.ts";

const company = (id: string, more: Partial<Company> = {}): Company => ({
  id,
  name: `Sample ${id}`,
  country: "AU",
  segment: "medspa",
  activity: null,
  locations: 1,
  phone: "+61 2 5550 0100",
  website: `https://${id}.example`,
  email: null,
  address: "",
  city: id,
  province: "NSW",
  lat: 0,
  lng: 0,
  ...more,
});
const fit = (score: number, more: Partial<FitSummary> = {}): FitSummary => ({
  status: "done",
  score,
  priority: "high",
  adTag: false,
  ...more,
});
const article = (companyId: string, topic: NewsItem["topic"], day: string) =>
  ({
    companyId,
    topic,
    publishedOn: day,
    seenOn: day,
    title: "Sample opens a second studio",
    publisher: "The Sample Times",
    url: "https://news.example/1",
  }) as NewsItem;
const known = (more: Partial<Known>): Known => ({
  companies: [],
  fits: {},
  pipelines: {},
  personOf: () => undefined,
  refuses: () => false,
  isTaken: () => false,
  articles: [],
  trends: [],
  today: "2026-12-30",
  ...more,
});
const ids = (k: Known, ...needs: Parameters<typeof spotlight>[1]) =>
  spotlight(k, needs, 10).spots.map((spot) => spot.company.id);

test("fresh good news beats a slightly better fit, and trouble takes a business out", () => {
  const all = known({
    companies: ["a", "b", "c"].map((id) => company(id)),
    fits: { a: fit(80), b: fit(70), c: fit(95) },
    articles: [
      article("b", "opening", "2026-12-20"),
      article("c", "trouble", "2026-12-01"),
    ],
  });
  assert.deepEqual(ids(all), ["b", "a"]);
  assert.deepEqual(ids(all, "news"), ["b"]);
  // Old news is no reason.
  assert.deepEqual(
    ids({ ...all, articles: [article("b", "opening", "2026-10-01")] }),
    ["c", "a", "b"],
  );
});

test("several wishes must all be true", () => {
  const owner = { name: "Dana Whitlock", title: "Owner" } as Contact;
  const all = known({
    companies: [company("a"), company("b", { locations: 3 }), company("c")],
    fits: {
      a: fit(60, { adTag: true }),
      b: fit(60, { adTag: true }),
      c: fit(60),
    },
    personOf: (id) => (id === "b" || id === "c" ? owner : undefined),
  });
  assert.deepEqual(ids(all, "ads", "owner"), ["b"]);
  assert.deepEqual(ids(all, "growing", "reach"), []);
});

test("leaves out whom somebody works on, chains and unchecked businesses", () => {
  const all = known({
    companies: [
      company("a"),
      company("b"),
      company("c"),
      company("d", { locations: 40 }),
      company("e", { segment: "agency" }),
      company("f"),
    ],
    fits: Object.fromEntries(
      ["a", "b", "c", "d", "e"].map((id) => [id, fit(80)]),
    ),
    pipelines: {
      a: { stage: "contacted", followUp: null, tries: 1, last: "email" },
    },
    isTaken: (id) => id === "b",
  });
  assert.deepEqual(ids(all), ["c"]);
});

test("points add up to the score, and lessons move it", () => {
  const trend = (verdict: "better" | "worse") => ({
    trait: "Type of business",
    value: "Med spas and aesthetics",
    good: 1,
    all: 40,
    verdict,
  });
  const score = (trends: Known["trends"]) => {
    const [spot] = spotlight(
      known({ companies: [company("a")], fits: { a: fit(80) }, trends }),
      [],
      1,
    ).spots;
    assert.equal(
      spot.parts.reduce((sum, { points }) => sum + points, 0),
      spot.score,
    );
    assert.equal(
      spot.parts.reduce((sum, { max }) => sum + max, 0),
      100,
    );
    return spot.score;
  };
  assert.equal(score([trend("better")]) - score([]), 5);
  assert.equal(score([]) - score([trend("worse")]), 5);
});

test("one town and one kind does not fill the list", () => {
  const all = ["a", "b", "c"].map((id) => company(id, { city: "Sydney" }));
  const { spots, matching } = spotlight(
    known({ companies: all, fits: { a: fit(80), b: fit(80), c: fit(80) } }),
    [],
    10,
  );
  assert.deepEqual([spots.length, matching], [2, 3]);
});
