import type { Industry, Size } from "./industries.ts";

export type Company = {
  id: string;
  name: string;
  industry: Industry;
  /** The directory's own description of what the business does. */
  activity: string | null;
  size: Size;
  phone: string | null;
  website: string | null;
  email: string | null;
  address: string;
  area: string | null;
  lng: number;
  lat: number;
};

export const CONTACTS = {
  phone: "Has a phone",
  website: "Has a website",
  email: "Has an email",
} as const;
export type ContactKind = keyof typeof CONTACTS;

/** An empty set means no filter. */
export type Filters = {
  search: string;
  industries: ReadonlySet<Industry>;
  sizes: ReadonlySet<Size>;
  areas: ReadonlySet<string>;
  contacts: ReadonlySet<ContactKind>;
  hideSaved: boolean;
};

export const NO_FILTERS: Filters = {
  search: "",
  industries: new Set(),
  sizes: new Set(),
  areas: new Set(),
  contacts: new Set(),
  hideSaved: false,
};

/** Where to start: paperwork-heavy industries, small enough that the owner decides. */
export const GOOD_FIT: Filters = {
  ...NO_FILTERS,
  industries: new Set(["wholesale", "transport", "construction"]),
  sizes: new Set(["small", "medium", "large"]),
  contacts: new Set(["phone"]),
};

export function filterCompanies(
  companies: readonly Company[],
  filters: Filters,
  saved: ReadonlySet<string>,
): Company[] {
  const words = filters.search.toLowerCase().split(/\s+/).filter(Boolean);
  return companies.filter((company) => {
    if (filters.industries.size && !filters.industries.has(company.industry))
      return false;
    if (filters.sizes.size && !filters.sizes.has(company.size)) return false;
    if (
      filters.areas.size &&
      !(company.area && filters.areas.has(company.area))
    )
      return false;
    for (const kind of filters.contacts) if (!company[kind]) return false;
    if (filters.hideSaved && saved.has(company.id)) return false;
    if (!words.length) return true;
    const text =
      `${company.name} ${company.activity ?? ""} ${company.address}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
}

/** Contact order breaks ties by id, which mixes the alphabet instead of favouring the letter A. */
export type Sort = "contact" | "name";

export function sortCompanies(companies: Company[], sort: Sort): Company[] {
  const details = (company: Company) =>
    Number(!!company.phone) +
    Number(!!company.website) +
    Number(!!company.email);
  return companies.toSorted((a, b) =>
    sort === "name"
      ? a.name.localeCompare(b.name)
      : details(b) - details(a) || a.id.localeCompare(b.id),
  );
}
