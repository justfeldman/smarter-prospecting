/**
 * Reads a request such as "med spas in Perth that advertise, owner known". Fixed rules read it, and the page shows
 * what was understood, so that nothing is quietly ignored.
 */
import type { Company } from "../../data/model.ts";
import { COUNTRIES, type Country, COUNTRY_KEYS } from "../../lib/countries.ts";
import { plain } from "../../lib/search.ts";
import { type Segment, SEGMENT_KEYS, SEGMENTS } from "../../lib/segments.ts";
import { type Need, NEED_KEYS, NEEDS } from "../spotlight/rank.ts";

export type Asked = {
  segments: Segment[];
  needs: Need[];
  country: Country | null;
  regions: { country: Country; code: string }[];
  cities: string[];
  /** Fewest locations. */
  locations: number;
  /** Looked for in the name and the kind of business. */
  words: string[];
  /** Something asked for that we cannot know. */
  notes: string[];
};

const KINDS: [Segment, RegExp][] = [
  [
    "medspa",
    /\b(med(ical)? ?spas?|aesthetics?( clinics?)?|cosmetic clinics?|skin clinics?|laser clinics?|beauty clinics?)\b/g,
  ],
  ["fitness", /\b(gyms?|fitness( studios?| clubs?)?)\b/g],
  ["agency", /\b((marketing|ad|advertising|media|creative) )?agenc(y|ies)\b/g],
  [
    "store",
    /\b(online (stores?|shops?|brands?)|e-?commerce( brands?| stores?)?|shopify stores?|retail(ers?)?|brands?|stores?|shops?)\b/g,
  ],
];
const WISHES: [Need, RegExp][] = [
  [
    "ads",
    /\b((that|who|which) (are )?(advertis(e|ing)|run(ning)? ads|pay(ing)? for ads)|advertis(e|ing|ers?)|(paying for|running|run) ads|active(ly)? (marketing|advertising)|ads)\b/g,
  ],
  [
    "footage",
    /\b((has|have|having|with) (video|footage|videos)|footage|videos?)\b/g,
  ],
  [
    "owner",
    /\b((with )?(the |their |a )?(owners?|founders?|decision-?makers?)( is| are)?( known| named| identified)?|names? known)\b/g,
  ],
  [
    "growing",
    /\b(grow(ing|th)|expanding|(with )?(several|multiple|many|more than one) (locations?|shops|sites|branches))\b/g,
  ],
  ["news", /\b(in the news|recent news|news)\b/g],
  [
    "reach",
    /\b((with )?(a )?(phone|number) and (an )?email|email and (a )?(phone|number)|contact details)\b/g,
  ],
];
const STAFF =
  /\b((with|under|over|about|more than|less than|fewer than|at least|up to) )*\d+( ?(-|–|to|and) ?\d+)?\+? ?(employees?|staff|people|workers?)\b/g;
const LOCATIONS =
  /\b(with )?(more than |at least |over )?(\d+)( ?(\+|or more|plus))? ?(locations?|shops|sites|branches)\b/g;
/** Words that carry no wish. */
const FILLER = new Set(
  "a an and the in near around at of for from with within that who which are is to or on by all any some more most best good top find show me get list give us i we want need looking search please companies company businesses business firms firm prospects prospect leads places identify their them they has have having it its new local small medium large".split(
    " ",
  ),
);
/** A town of a few entries may be a mistake in the source. */
const TOWN = 3;

/** Every town that enough businesses are in, and which countries have it. */
export function townsOf(
  companies: Iterable<Company>,
): Map<string, Map<Country, number>> {
  const towns = new Map<string, Map<Country, number>>();
  const spelled = new Map<string, string>();
  for (const { city, country } of companies) {
    if (!city) continue;
    let name = spelled.get(city);
    if (name === undefined) spelled.set(city, (name = plain(city)));
    const counts = towns.get(name) ?? new Map<Country, number>();
    counts.set(country, (counts.get(country) ?? 0) + 1);
    towns.set(name, counts);
  }
  for (const [name, counts] of towns)
    if ([...counts.values()].reduce((a, b) => a + b, 0) < TOWN)
      towns.delete(name);
  return towns;
}

export function understandAsk(
  typed: string,
  towns: ReadonlyMap<string, ReadonlyMap<Country, number>>,
  /** The country on the page, for a town or a region that several have. */
  country: Country,
): Asked {
  const asked: Asked = {
    segments: [],
    needs: [],
    country: null,
    regions: [],
    cities: [],
    locations: 0,
    words: [],
    notes: [],
  };
  let text = ` ${typed
    .normalize("NFKD")
    .replace(/[\u0300-\u036f.'’]/g, "")
    .toLowerCase()
    .replace(/[,;:!?()"“”/]/g, " ")
    .replace(/\s+/g, " ")} `;
  const take = (pattern: RegExp): string[] => {
    const found: string[] = [];
    text = text.replace(pattern, (match) => {
      found.push(match.trim());
      return " | ";
    });
    return found;
  };
  if (take(STAFF).length)
    asked.notes.push(
      "We do not know how many people work somewhere, so that was left out. Number of locations is the closest we have.",
    );
  text = text.replace(LOCATIONS, (_, __, over: string | undefined, count) => {
    asked.locations = Number(count) + (/more|over/.test(over ?? "") ? 1 : 0);
    return " | ";
  });

  // Written in full anywhere, or as a code in capitals, because "on" and "in" are words.
  const codes = new Set(typed.match(/\b[A-Z]{2,3}\b/g));
  for (const key of COUNTRY_KEYS) {
    const names = [
      plain(COUNTRIES[key].label),
      ...(key === "US" ? ["usa", "the states", "america"] : []),
      ...(key === "AU" ? ["aus"] : []),
    ];
    // "Western Australia" is a region.
    if (
      take(
        new RegExp(`(?<!\\b(?:western|south) )\\b(${names.join("|")})\\b`, "g"),
      ).length
    )
      asked.country = key;
  }
  // The country on the page goes first: WA is in two of them.
  const order = [
    asked.country ?? country,
    ...COUNTRY_KEYS.filter((key) => key !== (asked.country ?? country)),
  ];
  // The longest name first: "West Virginia" is not Virginia.
  const regions = order
    .flatMap((key) =>
      Object.entries<string>(COUNTRIES[key].regions).map(([code, name]) => ({
        country: key,
        code,
        name: plain(name),
      })),
    )
    .toSorted((a, b) => b.name.length - a.name.length);
  // New York is a town and a state. The town is what people mean, unless it is far away: Victoria.
  for (const { name, ...region } of regions)
    if (
      !towns.get(name)?.has(region.country) &&
      take(new RegExp(`\\b${name}\\b`, "g")).length
    )
      asked.regions.push(region);
  for (const code of codes) {
    const region = order
      .map((key) => ({ country: key, code }))
      .find((r) => Object.hasOwn(COUNTRIES[r.country].regions, r.code));
    if (!region) continue;
    asked.regions.push(region);
    take(new RegExp(`\\b${code.toLowerCase()}\\b`, "g"));
  }

  for (const [segment, pattern] of KINDS)
    if (take(pattern).length) asked.segments.push(segment);
  for (const [need, pattern] of WISHES)
    if (take(pattern).length) asked.needs.push(need);

  // Whatever is left is a town, or a word to look for.
  const rest = text.split(" ").filter(Boolean);
  for (let i = 0; i < rest.length; i++) {
    let size = Math.min(3, rest.length - i);
    for (; size > 0; size--) {
      const name = rest.slice(i, i + size).join(" ");
      if (!towns.has(name) || (size === 1 && FILLER.has(name))) continue;
      asked.cities.push(name);
      break;
    }
    if (size > 0) i += size - 1;
    else if (/[a-z0-9]/.test(rest[i]) && !FILLER.has(rest[i]))
      asked.words.push(rest[i]);
  }

  if (!asked.country) {
    const [region] = asked.regions;
    const counts = asked.cities[0] && towns.get(asked.cities[0]);
    if (region) asked.country = region.country;
    else if (counts)
      asked.country = counts.has(country)
        ? country
        : [...counts].toSorted((a, b) => b[1] - a[1])[0][0];
  }
  return asked;
}

export function matchesAsk(company: Company, asked: Asked): boolean {
  const { segments, regions, cities, words, locations } = asked;
  if (asked.country && company.country !== asked.country) return false;
  if (segments.length && !segments.includes(company.segment)) return false;
  if (company.locations < locations) return false;
  if (
    regions.length &&
    !regions.some(
      ({ country, code }) =>
        country === company.country && code === company.province,
    )
  )
    return false;
  if (cities.length && !(company.city && cities.includes(plain(company.city))))
    return false;
  if (!words.length) return true;
  const text = plain(`${company.name} ${company.activity ?? ""}`);
  // "Skincare" also stands for "skin care", and "bikes" for "bike".
  const joined = text.replaceAll(" ", "");
  return words.every(
    (word) => text.includes(word) || joined.includes(word.replace(/s$/, "")),
  );
}

const titled = (text: string) =>
  text.replace(/(^|[ -])\p{L}/gu, (letter) => letter.toUpperCase());

/** What was understood, in the words of the page. */
export function saysOf(asked: Asked): string[] {
  return [
    ...SEGMENT_KEYS.filter((key) => asked.segments.includes(key)).map(
      (key) => SEGMENTS[key].label,
    ),
    ...asked.cities.map(titled),
    ...asked.regions.map(
      ({ country, code }) =>
        (COUNTRIES[country].regions as Record<string, string>)[code],
    ),
    ...(asked.country ? [COUNTRIES[asked.country].label] : []),
    ...(asked.locations ? [`${asked.locations} or more locations`] : []),
    ...NEED_KEYS.filter((need) => asked.needs.includes(need)).map(
      (need) => NEEDS[need],
    ),
    ...asked.words.map((word) => `“${word}” in the name or type`),
  ];
}
