/**
 * What the outreach teaches us, and where to look next. Everything here is counting, so each decision can be
 * explained and checked. An AI model could be asked for more later; it would read these same numbers.
 */
import type {
  Company,
  Contact,
  Pipeline,
  Round,
  Region,
  Touch,
} from "../../data/model.ts";
import {
  COUNTRIES,
  type Country,
  COUNTRY_KEYS,
  openOrder,
  regionName,
} from "../../lib/countries.ts";
import {
  CHAIN,
  REACH,
  reachOf,
  type Segment,
  SEGMENTS,
} from "../../lib/segments.ts";
import { isAnswer, isTry } from "../outreach/plan.ts";
import type { Fits } from "../map/filters.ts";

/** Days without an answer before we count it as none. */
export const PATIENCE = 7;
/** With fewer than this, a difference is chance as often as not, so nothing is concluded. */
export const ENOUGH = 30;
/** How much the overall rate counts beside a group's own. Small groups stay close to it. */
const WEIGHT = 20;
/** Answers we expect from 100 companies until we have our own. A guess, and the same for all. */
const FIRST_GUESS = 0.03;
/** Every this many rounds, look where we know least. Without it we would only confirm ourselves. */
export const NEW_GROUND_EVERY = 4;
/** Australia comes first, then the United States. Canada has been read most. */
const FOCUS: Record<Country, number> = { AU: 1.5, US: 1, CA: 0.5 };
/** Agencies need another pitch, so the engine leaves them to a person. */
const LOOKS_FOR: Segment[] = ["store", "medspa", "fitness"];

/** One company, whether it went well, and what kind of company it is. */
type Case = { good: boolean; traits: Record<string, string> };
export type Verdict = "better" | "worse" | "same" | "early";
export type Trend = {
  trait: string;
  value: string;
  good: number;
  all: number;
  verdict: Verdict;
};

type Tally = { good: number; all: number };
const rateOf = ({ good, all }: Tally, expected: number, weight = WEIGHT) =>
  (good + weight * expected) / (all + weight);

const add = (tallies: Map<string, Tally>, key: string, good: boolean) => {
  const tally = tallies.get(key) ?? { good: 0, all: 0 };
  tally.good += Number(good);
  tally.all++;
  tallies.set(key, tally);
};

/** The range that the true rate is probably in (Wilson, 95%). */
function range({ good, all }: Tally): [number, number] {
  const z = 1.96;
  const p = good / all;
  const middle = p + (z * z) / (2 * all);
  const spread = z * Math.sqrt((p * (1 - p)) / all + (z * z) / (4 * all * all));
  const scale = 1 + (z * z) / all;
  return [(middle - spread) / scale, (middle + spread) / scale];
}

/** Compares each group with all the others. Best first within a trait. */
export function trends(cases: readonly Case[]): Trend[] {
  const total: Tally = { good: 0, all: 0 };
  const groups = new Map<string, Map<string, Tally>>();
  for (const { good, traits } of cases) {
    total.good += Number(good);
    total.all++;
    for (const [trait, value] of Object.entries(traits)) {
      if (!groups.has(trait)) groups.set(trait, new Map());
      add(groups.get(trait)!, value, good);
    }
  }
  return [...groups].flatMap(([trait, values]) =>
    [...values]
      .map(([value, tally]): Trend => {
        const rest = {
          good: total.good - tally.good,
          all: total.all - tally.all,
        };
        let verdict: Verdict = "early";
        if (tally.all >= ENOUGH && rest.all >= ENOUGH) {
          const [low, high] = range(tally);
          const [restLow, restHigh] = range(rest);
          verdict =
            low > restHigh ? "better" : high < restLow ? "worse" : "same";
        }
        return { trait, value, ...tally, verdict };
      })
      .sort(
        (a, b) =>
          // What is too small to judge comes last.
          Number(a.verdict === "early") - Number(b.verdict === "early") ||
          b.good / b.all - a.good / a.all ||
          b.all - a.all,
      ),
  );
}

export const traitsOf = (company: Company) => ({
  "Type of business": SEGMENTS[company.segment].label,
  Region: `${regionName(company.country, company.province) || "Not known"}, ${COUNTRIES[company.country].label}`,
  Size: REACH[reachOf(company.locations)].label,
});

/* ---------- What came of our contacts ---------- */

/** "waiting" is too recent to say. */
export type Answer = "interested" | "no" | "none" | "waiting";
export type Outcome = {
  company: Company;
  answer: Answer;
  /** Emails and calls until they answered, or all of them. */
  tries: number;
  first: Touch["kind"];
};

/** `now` is a moment, such as 2026-12-29T10:00:00Z. */
export function outcomes(
  companies: readonly Company[],
  touches: readonly Touch[],
  pipelines: Record<string, Pipeline>,
  now: string,
): Outcome[] {
  const byCompany = Map.groupBy(touches, ({ companyId }) => companyId);
  return companies.flatMap((company) => {
    const all = byCompany.get(company.id) ?? [];
    const from = all.findIndex(({ kind }) => isTry(kind));
    // Somebody who came to us tells nothing about our outreach.
    if (from < 0 || all.slice(0, from).length) return [];
    const reply = all.findIndex(({ kind }) => isAnswer(kind));
    const stage = pipelines[company.id]?.stage;
    const answer: Answer =
      stage === "notFit"
        ? "no"
        : all.some(({ kind }) => kind === "reply" || kind === "meeting") ||
            stage === "replied" ||
            stage === "meeting" ||
            stage === "client"
          ? "interested"
          : Date.parse(now) - Date.parse(all[0].at) < PATIENCE * 86_400_000
            ? "waiting"
            : "none";
    return [
      {
        company,
        answer,
        tries: reply < 0 ? all.length : reply,
        first: all[0].kind,
      },
    ];
  });
}

/** Which kinds of company answered with interest. */
export function contactTrends(
  results: readonly Outcome[],
  contacts: ReadonlyMap<string, Contact[]>,
  fits: Fits,
): Trend[] {
  return trends(
    results
      .filter(({ answer }) => answer !== "waiting")
      .map(({ company, answer, first }) => ({
        good: answer === "interested",
        traits: {
          ...traitsOf(company),
          "Who we wrote to": contacts.get(company.id)?.length
            ? "A named person is known"
            : "Nobody named",
          "Ad tag on their site": fits[company.id]?.adTag ? "Yes" : "No",
          "First contact":
            first === "call"
              ? "Call"
              : first === "visit"
                ? "Visit"
                : first === "dm"
                  ? "Instagram message"
                  : first === "linkedin"
                    ? "LinkedIn message"
                    : "Email",
        },
      })),
  );
}

/** How many answered after each try. */
export function byTry(results: readonly Outcome[]): Tally[] {
  const settled = results.filter(({ answer }) => answer !== "waiting");
  const most = Math.max(0, ...settled.map(({ tries }) => tries));
  return Array.from({ length: most }, (_, index) => ({
    good: settled.filter(
      ({ answer, tries }) => answer === "interested" && tries === index + 1,
    ).length,
    all: settled.filter(({ tries }) => tries > index).length,
  }));
}

/* ---------- What the websites say ---------- */

/** Which kinds of company turn out to be a strong fit once their website is read. */
export const siteTrends = (companies: readonly Company[], fits: Fits) =>
  trends(
    companies.flatMap((company) => {
      const priority = fits[company.id]?.priority;
      return priority
        ? [{ good: priority === "high", traits: traitsOf(company) }]
        : [];
    }),
  );

/* ---------- Where to look next ---------- */

export type Area = {
  country: Country;
  region: string;
  segment: Segment;
  /** False while its businesses are not in the database yet. */
  isOpen: boolean;
  /** What the latest round there found, or null before the first. */
  latest: { good: number; all: number } | null;
  /** Businesses whose website nobody has read. Not known before it is open. */
  unread: number | null;
  read: number;
  strong: number;
  contacted: number;
  interested: number;
  /** Interested companies we expect from reading 1,000 websites there. */
  expected: number;
};

const areaKey = (country: string, region: string | null, segment: string) =>
  `${country}/${region}/${segment}`;

const mayRead = ({ locations, province, segment }: Company) =>
  !!province && locations < CHAIN && LOOKS_FOR.includes(segment);

/** Every area with something left to read, best first. The next unopened region of a country counts. */
export function rankAreas(
  companies: readonly Company[],
  regions: readonly Region[],
  fits: Fits,
  results: readonly Outcome[],
  rounds: readonly Round[] = [],
): Area[] {
  const sites = new Map<string, Tally>();
  const answers = new Map<string, Tally>();
  const unread = new Map<string, number>();
  for (const company of companies) {
    const { id, country, province, segment } = company;
    if (!mayRead(company)) continue;
    const key = areaKey(country, province, segment);
    const fit = fits[id];
    if (!fit) unread.set(key, (unread.get(key) ?? 0) + 1);
    if (!fit?.priority) continue;
    for (const k of ["all", segment, key])
      add(sites, k, fit.priority === "high");
  }
  for (const { company, answer } of results) {
    if (answer === "waiting") continue;
    const { country, province, segment } = company;
    for (const k of ["all", segment, areaKey(country, province, segment)])
      add(answers, k, answer === "interested");
  }
  // The best websites of an area are read first, so its latest round says more than its whole past.
  const latest = new Map<string, Tally>();
  for (const { country, region, segment, sites, strong } of rounds) {
    const key = areaKey(country, region, segment);
    if (sites >= ENOUGH && !latest.has(key))
      latest.set(key, { good: strong, all: sites });
  }
  const none = { good: 0, all: 0 };
  // An area leans on its type of business, and that on everything, until it has numbers of its own.
  const rate = (
    from: Map<string, Tally>,
    segment: string,
    own: Tally,
    guess: number,
  ) =>
    rateOf(
      own,
      rateOf(from.get(segment) ?? none, rateOf(from.get("all") ?? none, guess)),
    );
  const area = (
    country: Country,
    region: string,
    segment: Segment,
    isOpen: boolean,
  ): Area => {
    const key = areaKey(country, region, segment);
    const read = sites.get(key) ?? none;
    const answered = answers.get(key) ?? none;
    return {
      country,
      region,
      segment,
      isOpen,
      unread: isOpen ? (unread.get(key) ?? 0) : null,
      read: read.all,
      strong: read.good,
      latest: latest.get(key) ?? null,
      contacted: answered.all,
      interested: answered.good,
      expected:
        1000 *
        rate(sites, segment, latest.get(key) ?? read, 0.1) *
        rate(answers, segment, answered, FIRST_GUESS),
    };
  };
  const open = regions.flatMap(({ country, region }) =>
    LOOKS_FOR.map((segment) => area(country, region, segment, true)),
  );
  const isOpen = new Set(regions.map((r) => `${r.country}/${r.region}`));
  const next = COUNTRY_KEYS.flatMap((country) => {
    const region = openOrder(country).find(
      (code) => !isOpen.has(`${country}/${code}`),
    );
    return region
      ? LOOKS_FOR.map((segment) => area(country, region, segment, false))
      : [];
  });
  return [...open, ...next]
    .filter(({ unread }) => unread !== 0)
    .sort(
      (a, b) =>
        b.expected * FOCUS[b.country] - a.expected * FOCUS[a.country] ||
        areaKey(a.country, a.region, a.segment).localeCompare(
          areaKey(b.country, b.region, b.segment),
        ),
    );
}

export type Decision = { area: Area; isNewGround: boolean; reason: string };

export const areaName = ({
  country,
  region,
  segment,
}: Pick<Area, "country" | "region" | "segment">) =>
  `${SEGMENTS[segment].label} in ${regionName(country, region)}, ${COUNTRIES[country].label}`;

/** What the next round does. Null when everything has been read. */
export function decide(
  areas: readonly Area[],
  rounds: readonly Pick<Round, "isNewGround" | "problem">[],
): Decision | null {
  if (!areas.length) return null;
  // New ground that failed is tried again, but not twice in a row: other work goes on meanwhile.
  const since = rounds.findIndex((r) => r.isNewGround && !r.problem);
  const isNewGround =
    (since < 0 ? rounds.length : since) >= NEW_GROUND_EVERY - 1 &&
    !rounds[0].problem;
  if (isNewGround) {
    const area = areas
      .filter(({ country }) => FOCUS[country] >= 1)
      .toSorted(
        (a, b) => a.read - b.read || Number(b.isOpen) - Number(a.isOpen),
      )[0];
    if (area)
      return {
        area,
        isNewGround,
        reason: area.isOpen
          ? `Every ${NEW_GROUND_EVERY}th round goes where we know least. Here ${area.read} websites were read.`
          : `Every ${NEW_GROUND_EVERY}th round goes where we know least. This state is not in the database yet.`,
      };
  }
  const area = areas[0];
  const fit = area.latest
    ? `${area.latest.good} of the ${area.latest.all} websites read in the last round there were a strong fit`
    : area.read
      ? `${area.strong} of the ${area.read} websites read there were a strong fit`
      : "It does well elsewhere, and nobody has read websites there yet";
  const answered = area.contacted
    ? `${area.interested} of ${area.contacted} contacted there were interested`
    : "nobody there has been contacted long enough to count";
  return {
    area,
    isNewGround: false,
    reason: `Best outlook. ${fit}, and ${answered}.`,
  };
}

/** The unread companies of an area, the likeliest first: by their line of business, then an email address. */
export function pickUnread(
  companies: readonly Company[],
  area: Pick<Area, "country" | "region" | "segment">,
  fits: Fits,
  count: number,
): Company[] {
  const lines = new Map<string, Tally>();
  const line = ({ activity, locations }: Company) =>
    `${activity}/${reachOf(locations)}`;
  const total: Tally = { good: 0, all: 0 };
  for (const company of companies) {
    const priority = fits[company.id]?.priority;
    if (!priority || company.segment !== area.segment) continue;
    add(lines, line(company), priority === "high");
    total.good += Number(priority === "high");
    total.all++;
  }
  const usual = rateOf(total, 0.1);
  const chance = (company: Company) =>
    rateOf(lines.get(line(company)) ?? { good: 0, all: 0 }, usual);
  return companies
    .filter(
      (company) =>
        !fits[company.id] &&
        mayRead(company) &&
        company.country === area.country &&
        company.province === area.region &&
        company.segment === area.segment,
    )
    .map((company) => ({ company, chance: chance(company) }))
    .sort(
      (a, b) =>
        Number(!!b.company.email) - Number(!!a.company.email) ||
        b.chance - a.chance ||
        (a.company.id < b.company.id ? -1 : 1),
    )
    .slice(0, count)
    .map(({ company }) => company);
}

/** Puts the companies most like those that answered first. Keeps the order while we know nothing. */
export function likeliestFirst(
  companies: readonly Company[],
  results: readonly Outcome[],
): Company[] {
  const learned = contactTrends(results, new Map(), {}).filter(
    ({ verdict }) => verdict === "better" || verdict === "worse",
  );
  const weight = new Map(
    learned.map(({ trait, value, verdict }) => [
      `${trait}/${value}`,
      verdict === "better" ? 1 : -1,
    ]),
  );
  const score = (company: Company) =>
    Object.entries(traitsOf(company)).reduce(
      (sum, [trait, value]) => sum + (weight.get(`${trait}/${value}`) ?? 0),
      0,
    );
  return companies.toSorted((a, b) => score(b) - score(a));
}
