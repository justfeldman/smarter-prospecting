/** The countries we look for buyers in. To add one, add it here and to the map of the preview. */
type CountryRules = {
  label: string;
  /** What its largest parts are called, and their codes. */
  region: string;
  regions: Record<string, string>;
  /** West, south, east, north: where its places are. */
  box: readonly [number, number, number, number];
  /** What the map opens on, and what a phone opens on: the part with most of the businesses. */
  view: readonly [number, number, number, number];
  phoneView: readonly [number, number, number, number];
  /** Keeps ids apart when one website serves two countries. Canada was first and has none. */
  idPrefix: string;
  /** Writes a number, given as digits and perhaps a plus, or null when it is not one of theirs. */
  phone: (digits: string) => string | null;
};

export const COUNTRIES = {
  CA: {
    label: "Canada",
    region: "Province",
    regions: {
      AB: "Alberta",
      BC: "British Columbia",
      MB: "Manitoba",
      NB: "New Brunswick",
      NL: "Newfoundland and Labrador",
      NS: "Nova Scotia",
      NT: "Northwest Territories",
      NU: "Nunavut",
      ON: "Ontario",
      PE: "Prince Edward Island",
      QC: "Quebec",
      SK: "Saskatchewan",
      YT: "Yukon",
    },
    box: [-141.1, 41.6, -52.5, 83.5],
    view: [-133, 42, -51, 57],
    phoneView: [-84, 41.7, -71, 47.2],
    idPrefix: "",
    phone: (digits) =>
      /^\+?1?(\d{3})(\d{3})(\d{4})$/.exec(digits)?.slice(1).join("-") ?? null,
  },
  AU: {
    label: "Australia",
    region: "State",
    regions: {
      ACT: "Australian Capital Territory",
      NSW: "New South Wales",
      NT: "Northern Territory",
      QLD: "Queensland",
      SA: "South Australia",
      TAS: "Tasmania",
      VIC: "Victoria",
      WA: "Western Australia",
    },
    box: [112, -44, 154.5, -9],
    view: [112, -44, 155, -10],
    phoneView: [143, -39.5, 154, -26],
    idPrefix: "AU:",
    phone: australianPhone,
  },
} as const satisfies Record<string, CountryRules>;

export type Country = keyof typeof COUNTRIES;
export const COUNTRY_KEYS = Object.keys(COUNTRIES) as Country[];
export const isCountry = (value: unknown): value is Country =>
  typeof value === "string" && value in COUNTRIES;
export const regionName = (country: Country, code: string | null) =>
  (COUNTRIES[country].regions as Record<string, string>)[code ?? ""] ?? "";

/** With the country's code, because we call from abroad. 13, 1300 and 1800 numbers have none. */
function australianPhone(digits: string): string | null {
  const own = digits.replace(/^(\+?61|0)0?/, "");
  const parts =
    /^(1[38]00)(\d{3})(\d{3})$/.exec(own) ??
    /^(13)(\d{2})(\d{2})$/.exec(own) ??
    /^(4\d{2})(\d{3})(\d{3})$/.exec(own) ??
    /^([2378])(\d{4})(\d{4})$/.exec(own);
  if (!parts) return null;
  const text = parts.slice(1).join(" ");
  return own.startsWith("1") ? text : `+61 ${text}`;
}
