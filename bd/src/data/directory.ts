/**
 * Businesses in the countries we sell to, from Overture Maps, a free and open map of the world's places. A new
 * release comes out monthly and old ones are deleted, so the newest is looked up each time.
 * Licences: https://docs.overturemaps.org/attribution/
 */
import { createHash } from "node:crypto";
import { COUNTRIES, type Country } from "../lib/countries.ts";
import { CATEGORIES, type Segment, segmentOf } from "../lib/segments.ts";

const BUCKET = "https://overturemaps-us-west-2.s3.amazonaws.com";
/** Below this Overture itself doubts that the place exists. */
const MIN_CONFIDENCE = 0.5;

/** One place, as the source has it. */
export type Place = {
  id: string;
  name: string | null;
  category: string;
  website: string | null;
  socials: string[] | null;
  phone: string | null;
  email: string | null;
  street: string | null;
  city: string | null;
  region: string | null;
  postcode: string | null;
  confidence: number;
  lng: number;
  lat: number;
};

/** One business, with all its places counted. */
export type Listing = {
  id: string;
  name: string;
  country: Country;
  segment: Segment;
  activity: string | null;
  locations: number;
  phone: string | null;
  website: string | null;
  email: string | null;
  address: string;
  city: string | null;
  province: string | null;
  lng: number;
  lat: number;
};

export async function fetchDirectory(country: Country): Promise<Listing[]> {
  const [west, south, east, north] = COUNTRIES[country].box;
  const files = await newestFiles();
  const { DuckDBInstance } = await import("@duckdb/node-api");
  const database = await DuckDBInstance.create();
  const connection = await database.connect();
  try {
    await connection.run("INSTALL httpfs; LOAD httpfs");
    const proxy = process.env.https_proxy ?? process.env.HTTPS_PROXY;
    if (proxy)
      await connection.run(
        `SET http_proxy = '${new URL(proxy).host.replaceAll("'", "")}'`,
      );
    const list = (values: readonly string[]) =>
      values.map((value) => `'${value.replaceAll("'", "''")}'`).join(", ");
    // The box limits what is downloaded; the country decides what is kept.
    const result = await connection.runAndReadAll(`
      SELECT id, names.primary AS name, taxonomy.primary AS category, websites[1] AS website,
        to_json(socials)::VARCHAR AS socials, phones[1] AS phone, emails[1] AS email,
        addresses[1].freeform AS street, addresses[1].locality AS city,
        addresses[1].region AS region, addresses[1].postcode AS postcode, confidence,
        (bbox.xmin + bbox.xmax) / 2 AS lng, (bbox.ymin + bbox.ymax) / 2 AS lat
      FROM read_parquet([${list(files)}])
      WHERE bbox.xmin BETWEEN ${west} AND ${east} AND bbox.ymin BETWEEN ${south} AND ${north}
        AND addresses[1].country = '${country}' AND len(websites) > 0
        AND confidence >= ${MIN_CONFIDENCE}
        AND coalesce(operating_status, 'open') <> 'permanently_closed'
        AND taxonomy.primary IN (${list(CATEGORIES)})`);
    const listings = groupPlaces(
      result.getRowObjectsJS().map(
        (row) =>
          ({
            ...row,
            socials: JSON.parse((row.socials as string | null) ?? "null"),
          }) as Place,
      ),
      country,
    );
    if (!listings.length) throw new Error("The business directory was empty");
    return listings;
  } finally {
    connection.closeSync();
    database.closeSync();
  }
}

async function newestFiles(): Promise<string[]> {
  const keys = async (query: string, tag: string) => {
    const response = await fetch(`${BUCKET}/?list-type=2&${query}`, {
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok)
      throw new Error("The business directory could not be read");
    const pattern = new RegExp(`<${tag}>(release/[\\w./=-]+)</${tag}>`, "g");
    return [...(await response.text()).matchAll(pattern)].map((m) => m[1]);
  };
  const releases = await keys("prefix=release/&delimiter=/", "Prefix");
  const newest = releases
    .filter((r) => /\d{4}-/.test(r))
    .sort()
    .at(-1);
  if (!newest) throw new Error("The business directory has no release");
  const files = await keys(`prefix=${newest}theme=places/type=place/`, "Key");
  return files
    .filter((file) => file.endsWith(".parquet"))
    .map((file) => `${BUCKET}/${file}`);
}

/** Sites many businesses share. A page there is not a business's own website. */
const SHARED =
  /(^|\.)(facebook|instagram|twitter|x|tiktok|youtube|linkedin|pinterest|linktr|linkin|beacons|bit|goo|google|yelp|yp|pagesjaunes|yellowpages|hotfrog|canpages|cylex|vagaro|fresha|booksy|squareup|gorendezvous|janeapp|mindbodyonline|setmore|calendly|etsy|amazon|ebay|wa|t|tripadvisor|canada411|kijiji|groupon|truelocal|localsearch|womo|wordofmouth|startlocal|aussieweb|oneflare|hipages|gumtree|whereis|timely|gettimely|kitomba|shortcuts|bookwell|classpass|hotdoc|healthengine|yalwa|localize123|momence|wellnessliving|clubworx|glofox|phorest|eventbrite|depop|tinyurl|beautisoftware|acuityscheduling|auspost|makeonlinebooking|jotform|vigyr|gymcatch|thelott|bookeo|naturaltherapypages|westfield|stockland|apple|myaccount\.clubfit)\.(com|com\.au|net\.au|ca|ee|co|ly|gl|bio|me|to|app|canada-advisor\.ca)$|(^|\.)(g\.page|bio\.site|msha\.ke|forms\.gle|mndbdy\.ly)$/;

/** One business per website: a chain's shops share one. */
export function groupPlaces(
  places: readonly Place[],
  country: Country = "CA",
): Listing[] {
  const { regions, idPrefix, phone } = COUNTRIES[country];
  const bySite = new Map<string, Place[]>();
  for (const place of places) {
    const site = siteOf(place.website);
    if (!site || !text(place.name) || !segmentOf(place.category)) continue;
    const group = bySite.get(site);
    if (group) group.push(place);
    else bySite.set(site, [place]);
  }
  return [...bySite].map(([site, group]) => {
    // The surest place stands for the business; the id keeps the choice steady.
    group.sort(
      (a, b) => b.confidence - a.confidence || a.id.localeCompare(b.id),
    );
    const [main] = group;
    const region = main.region?.replace(/^[A-Z]{2}-/i, "").toUpperCase() ?? "";
    const province = region in regions ? region : null;
    const street = text(main.street);
    const city = text(main.city);
    // The same place is sometimes there twice, a few metres apart.
    const spots = new Set(
      group.map(({ lng, lat }) => `${lng.toFixed(3)},${lat.toFixed(3)}`),
    );
    const host = /^(?:https?:\/\/)?([^/?#]+)/i.exec(main.website!)![1];
    return {
      id: createHash("sha256")
        .update(idPrefix + site)
        .digest("hex")
        .slice(0, 16),
      name: mostCommon(group.map((place) => text(place.name)!)),
      country,
      segment: segmentOf(main.category),
      activity: readable(main.category),
      locations: spots.size,
      phone:
        phone(main.phone?.replace(/[^\d+]/g, "") ?? "") ?? text(main.phone),
      website: `http://${host.toLowerCase()}`,
      email: emailOf(main.email),
      address: [
        street,
        city,
        [province, text(main.postcode)].filter(Boolean).join(" "),
      ]
        .filter(Boolean)
        .join(", "),
      city,
      province,
      lng: main.lng,
      lat: main.lat,
    };
  });
}

/** What identifies a website: quillmont.example for shop.quillmont.example/en. */
export function siteOf(website: string | null): string | null {
  const host = /^(?:https?:\/\/)?([^/?#]+)/i.exec(website ?? "")?.[1];
  const site = host
    ?.toLowerCase()
    .replace(
      /^(www|stores?|shop|locations?|en|fr|m)\.(?!(com|net)\.au$)(?=[^.]+\.)/,
      "",
    );
  return site &&
    /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(site) &&
    !SHARED.test(site)
    ? site
    : null;
}

function mostCommon(names: string[]): string {
  const counts = new Map<string, number>();
  for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1);
  return [...counts].reduce((best, next) =>
    next[1] > best[1] ? next : best,
  )[0];
}

const text = (value: string | null) =>
  value?.replace(/\s+/g, " ").trim() || null;

const readable = (category: string) =>
  category[0].toUpperCase() + category.slice(1).replaceAll("_", " ");

/** Webmail addresses are often somebody's personal one, so they are left out. */
function emailOf(value: string | null): string | null {
  const email = value?.trim().toLowerCase();
  if (!email || !/^[\w.+'-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(email))
    return null;
  return /@(gmail|googlemail|hotmail|outlook|live|msn|yahoo|ymail|icloud|me|aol|rogers|bell|bellnet|sympatico|videotron|shaw|telus|cogeco|primus|on\.aibn|bigpond|telstra|optusnet|optus|tpg|iinet|internode|westnet|ozemail|dodo|aapt|y7mail|rocketmail|exetel|netspace|protonmail|proton)\./.test(
    email,
  )
    ? null
    : email;
}
