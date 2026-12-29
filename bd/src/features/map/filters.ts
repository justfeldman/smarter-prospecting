import type {
  Company,
  FitSummary,
  Pipeline,
  Priority,
  Stage,
} from "../../data/model.ts";
import { regionName } from "../../lib/countries.ts";
import {
  CHAIN,
  type Reach,
  reachOf,
  type Segment,
} from "../../lib/segments.ts";
import { type PinKind, pinOf } from "../outreach/plan.ts";
import { compareFit } from "../fit/score.ts";

export const CONTACTS = {
  phone: "Has a phone",
  email: "Has an email",
} as const;
export type ContactKind = keyof typeof CONTACTS;

export const FITS = {
  high: "High priority",
  medium: "Medium priority",
  low: "Low priority",
  unchecked: "Not checked",
  unavailable: "Site not readable",
} as const;
export type FitKind = keyof typeof FITS;

/** An empty set means no filter. */
export type Filters = {
  search: string;
  segments: ReadonlySet<Segment>;
  provinces: ReadonlySet<string>;
  reach: ReadonlySet<Reach>;
  fits: ReadonlySet<FitKind>;
  contacts: ReadonlySet<ContactKind>;
  /** "none" is a company nobody has reviewed. */
  stages: ReadonlySet<Stage | "none">;
  /** What the pin says. */
  pins: ReadonlySet<PinKind>;
  hideSaved: boolean;
};

export const NO_FILTERS: Filters = {
  search: "",
  segments: new Set(),
  provinces: new Set(),
  reach: new Set(),
  fits: new Set(),
  contacts: new Set(),
  stages: new Set(),
  pins: new Set(),
  hideSaved: false,
};

/** Where to start: the kinds that fitted best in our test, without the big chains. */
export const GOOD_FIT: Filters = {
  ...NO_FILTERS,
  segments: new Set(["store", "medspa", "agency"]),
  reach: new Set(["one", "few", "many"]),
  hideSaved: true,
};

export type Fits = Record<string, FitSummary>;

const fitKind = (fit?: FitSummary): FitKind =>
  (fit?.priority as Priority | null | undefined) ??
  (fit?.status === "unavailable" ? "unavailable" : "unchecked");

export function filterCompanies(
  companies: readonly Company[],
  filters: Filters,
  saved: ReadonlySet<string>,
  fits: Fits,
  pipelines: Record<string, Pipeline>,
): Company[] {
  const words = filters.search.toLowerCase().split(/\s+/).filter(Boolean);
  return companies.filter((company) => {
    if (filters.segments.size && !filters.segments.has(company.segment))
      return false;
    if (
      filters.provinces.size &&
      !(company.province && filters.provinces.has(company.province))
    )
      return false;
    if (filters.reach.size && !filters.reach.has(reachOf(company.locations)))
      return false;
    if (filters.fits.size && !filters.fits.has(fitKind(fits[company.id])))
      return false;
    if (
      filters.stages.size &&
      !filters.stages.has(pipelines[company.id]?.stage ?? "none")
    )
      return false;
    if (filters.pins.size && !filters.pins.has(pinOf(pipelines[company.id])))
      return false;
    for (const kind of filters.contacts) if (!company[kind]) return false;
    if (filters.hideSaved && saved.has(company.id)) return false;
    if (!words.length) return true;
    const text =
      `${company.name} ${company.activity ?? ""} ${company.address} ${regionName(company.country, company.province)}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
}

export type Sort = "fit" | "name";

/**
 * Before a check, a few locations and full contact details are the best hints we have. Ties go by
 * id, which mixes the alphabet instead of favouring the letter A.
 */
export function sortCompanies(
  companies: Company[],
  sort: Sort,
  fits: Fits,
): Company[] {
  if (sort === "name")
    return companies.toSorted((a, b) => a.name.localeCompare(b.name));
  const hints = ({ locations, phone, email }: Company) =>
    (locations > 1 && locations < CHAIN ? 2 : locations >= CHAIN ? -3 : 0) +
    Number(!!phone) +
    Number(!!email);
  return companies.toSorted(
    (a, b) =>
      compareFit(fits[a.id], fits[b.id]) ||
      hints(b) - hints(a) ||
      (a.id < b.id ? -1 : 1),
  );
}
