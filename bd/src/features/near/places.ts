/** Where somebody is, and which businesses are close by. */
import type { Company } from "../../data/model.ts";
import { COUNTRIES, COUNTRY_KEYS, type Country } from "../../lib/countries.ts";

export type Point = { lat: number; lng: number };
export type Place = Point & { label: string };

/** The list that somebody on the road works from. Anybody on the team can add to it. */
export const ROAD = "On the road";
/** Further than this is another trip. */
export const REACH_KM = 100;

/** To start from with one tap. The points are the city centres. */
export const CITIES: Record<Country, Place[]> = {
  AU: [
    { label: "Sydney, NSW, Australia", lat: -33.869, lng: 151.209 },
    { label: "Melbourne, VIC, Australia", lat: -37.814, lng: 144.963 },
    { label: "Brisbane, QLD, Australia", lat: -27.47, lng: 153.025 },
    { label: "Gold Coast, QLD, Australia", lat: -28.017, lng: 153.4 },
    { label: "Perth, WA, Australia", lat: -31.953, lng: 115.857 },
    { label: "Adelaide, SA, Australia", lat: -34.929, lng: 138.601 },
  ],
  CA: [
    { label: "Toronto, ON, Canada", lat: 43.653, lng: -79.383 },
    { label: "Vancouver, BC, Canada", lat: 49.283, lng: -123.121 },
    { label: "Montréal, QC, Canada", lat: 45.502, lng: -73.567 },
    { label: "Calgary, AB, Canada", lat: 51.045, lng: -114.072 },
  ],
  US: [
    { label: "Los Angeles, CA, United States", lat: 34.052, lng: -118.244 },
    { label: "San Diego, CA, United States", lat: 32.716, lng: -117.161 },
  ],
};

const EARTH_KM = 6371;
const rad = (degrees: number) => (degrees * Math.PI) / 180;

/** As the crow flies. */
export function kmBetween(a: Point, b: Point): number {
  const half = (from: number, to: number) => Math.sin(rad(to - from) / 2) ** 2;
  return (
    2 *
    EARTH_KM *
    Math.asin(
      Math.sqrt(
        half(a.lat, b.lat) +
          Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * half(a.lng, b.lng),
      ),
    )
  );
}

export const kmText = (km: number) =>
  km < 1
    ? `${Math.max(50, Math.round(km * 20) * 50)} m`
    : `${km.toFixed(km < 10 ? 1 : 0)} km`;

/** The countries a point may be in. Their boxes overlap, so there can be two. */
export const countriesAt = ({ lat, lng }: Point): Country[] =>
  COUNTRY_KEYS.filter((key) => {
    const [west, south, east, north] = COUNTRIES[key].box;
    return lng >= west && lng <= east && lat >= south && lat <= north;
  });

const plain = (text: string) =>
  text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f.'’]/g, "")
    .toLowerCase()
    .trim();
const titled = (city: string) =>
  city === city.toUpperCase()
    ? city
        .toLowerCase()
        .replace(/(?<![\p{L}'’])\p{L}/gu, (l) => l.toUpperCase())
    : city;
const middle = (all: number[]) =>
  all.toSorted((a, b) => a - b)[Math.floor(all.length / 2)];

/** A postcode as typed: 3058, 92335, K1Y or K1Y 2S2. Of a Canadian one, the first half is the area. */
const codeIn = (text: string) =>
  /^(\d{4,5})$/.exec(text.trim())?.[1] ??
  /^([a-z]\d[a-z])(?: ?\d[a-z]\d)?$/i.exec(text.trim())?.[1].toUpperCase();
const codeOf = (address: string) =>
  /\b(\d{4,5})(?:-\d{4})?$/.exec(address)?.[1] ??
  /\b([A-Z]\d[A-Z]) ?\d[A-Z]\d$/.exec(address)?.[1];

/** Places that fit what somebody typed, best first. They are the middle of the businesses we know there. */
export function placesFor(
  typed: string,
  companies: Iterable<Company>,
  most = 5,
): Place[] {
  const code = codeIn(typed);
  const [town, region = ""] = typed.split(",").map(plain);
  if (!code && town.length < 2) return [];
  const found = new Map<
    string,
    { label: string; isExact: boolean; lat: number[]; lng: number[] }
  >();
  for (const { address, city, province, country, lat, lng } of companies) {
    // Without a region we cannot say which town of that name it is.
    if (!city || !province) continue;
    const name = plain(city);
    if (
      code
        ? codeOf(address) !== code
        : !name.startsWith(town) ||
          (region && !plain(province).startsWith(region))
    )
      continue;
    // The source writes SYDNEY and Sydney for one town.
    // A postcode can hold several suburbs. It is one place all the same.
    const key = `${code ?? name}/${province}/${country}`;
    const place = found.get(key) ?? {
      label: `${code ? `${code} ` : ""}${titled(city)}, ${province}, ${COUNTRIES[country].label}`,
      isExact: !!code || name === town,
      lat: [],
      lng: [],
    };
    place.lat.push(lat);
    place.lng.push(lng);
    found.set(key, place);
  }
  const all = [...found.values()];
  const exact = all.filter(({ isExact }) => isExact);
  // Longer names are only for somebody who did not type the whole name.
  return (exact.length ? exact : all)
    .toSorted(
      (a, b) =>
        Number(b.isExact) - Number(a.isExact) || b.lat.length - a.lat.length,
    )
    .slice(0, most)
    .map(({ label, lat, lng }) => ({
      label,
      lat: middle(lat),
      lng: middle(lng),
    }));
}

/** The closest of them, nearest first. */
export function closest<T extends Point>(
  point: Point,
  all: readonly T[],
  count: number,
): (T & { km: number })[] {
  return all
    .map((item) => ({ ...item, km: kmBetween(point, item) }))
    .filter(({ km }) => km <= REACH_KM)
    .toSorted((a, b) => a.km - b.km)
    .slice(0, count);
}
