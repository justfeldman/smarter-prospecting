/**
 * Finds businesses that have a website, by kind and town, in OpenStreetMap: a public directory anybody may use
 * if they credit it. Chains are left out, because they seldom buy from somebody new.
 */
import { setTimeout as sleep } from "node:timers/promises";
import { type Country, KINDS, type Kind } from "./kinds.ts";
import type { Business } from "./model.ts";
import { siteOf } from "./sites.ts";

const HEADERS = {
  "user-agent": "SalesBoardReader/0.1",
  accept: "application/json",
};
const RADIUS = 25_000;
const MOST = 400;
/** Less than a host allows for one request. */
const PATIENCE = 40_000;
const MOST_TURNS = 9;
/** More addresses than this under one website is a chain. */
const CHAIN = 10;
const DIRECTORIES = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
];

/** The directory could not answer. The message is shown to the user. */
export class NotFound extends Error {}

type Fetch = typeof fetch;
type Place = { lat: string; lon: string; name: string };
type Element = { type: string; id: number; tags?: Record<string, string> };

export async function findBusinesses(
  kind: Kind,
  town: string,
  country: Country,
  get: Fetch = fetch,
  wait = 4_000,
): Promise<{ place: string; businesses: Business[] }> {
  const query = new URLSearchParams({
    q: town,
    countrycodes: country.toLowerCase(),
    featureType: "settlement",
    format: "jsonv2",
    limit: "1",
  });
  const answer = await ask(
    get,
    `https://nominatim.openstreetmap.org/search?${query}`,
    { headers: HEADERS, signal: AbortSignal.timeout(10_000) },
  );
  if (!answer)
    throw new NotFound("The map did not answer. Try again in a minute.");
  const [place] = answer as Place[];
  if (!place) throw new NotFound(`No town called “${town}” was found there.`);

  const [lat, lon] = [Number(place.lat), Number(place.lon)];
  const parts = KINDS[kind].tags.flatMap((tag) =>
    ["website", "contact:website"].map(
      (key) =>
        `nwr${tag}["name"]["${key}"][!"brand:wikidata"](around:${RADIUS},${lat},${lon});`,
    ),
  );
  const body = new URLSearchParams({
    data: `[out:json][timeout:20];(${parts.join("")});out tags ${MOST};`,
  });
  // Free servers that many people share are often busy for a moment, so each is asked more than once.
  const until = Date.now() + PATIENCE;
  for (let turn = 0; Date.now() < until; turn++) {
    if (turn) await sleep(turn % DIRECTORIES.length ? 0 : wait);
    const found = await ask(get, DIRECTORIES[turn % DIRECTORIES.length], {
      method: "POST",
      headers: HEADERS,
      body,
      signal: AbortSignal.timeout(
        Math.max(1_000, Math.min(20_000, until - Date.now())),
      ),
    });
    const { elements, remark } = (found ?? {}) as {
      elements?: Element[];
      remark?: string;
    };
    // A remark means it gave up part of the way, so an empty list is not "nothing there".
    if (elements && (elements.length || !remark))
      return {
        place: place.name,
        businesses: read(elements, place.name, country),
      };
    if (turn >= MOST_TURNS) break;
  }
  throw new NotFound(
    "The free directory is busy right now. Try again in a few minutes, or paste websites instead.",
  );
}

async function ask(
  get: Fetch,
  url: string,
  options: RequestInit,
): Promise<unknown> {
  try {
    const response = await get(url, options);
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}

/** One business for each website. */
function read(elements: Element[], town: string, country: string): Business[] {
  const sites = new Map<string, Business>();
  for (const { type, id, tags = {} } of elements) {
    const website = (tags.website ?? tags["contact:website"] ?? "")
      .split(";")[0]
      .trim();
    const site = siteOf(website);
    if (!site) continue;
    const known = sites.get(site);
    if (known) known.locations++;
    else
      sites.set(site, {
        name: tags.name,
        website: /^https?:\/\//i.test(website) ? website : `https://${website}`,
        phone:
          (tags.phone ?? tags["contact:phone"] ?? "").split(";")[0].trim() ||
          null,
        city: tags["addr:suburb"] ?? tags["addr:city"] ?? town,
        country,
        locations: 1,
        source: `https://www.openstreetmap.org/${type}/${id}`,
      });
  }
  return [...sites.values()].filter(({ locations }) => locations <= CHAIN);
}
