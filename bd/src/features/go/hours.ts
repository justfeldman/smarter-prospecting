/** What time it is where a company is, so that nobody is called at night. */
import type { Company } from "../../data/model.ts";
import type { Country } from "../../lib/countries.ts";

/** The clock most of a region keeps. A few have two; then it is the one with more people. */
const CLOCKS: Record<Country, Record<string, string>> = {
  CA: {
    "America/Vancouver": "BC",
    "America/Whitehorse": "YT",
    "America/Edmonton": "AB NT",
    "America/Regina": "SK",
    "America/Winnipeg": "MB",
    "America/Toronto": "ON QC NU",
    "America/Halifax": "NB NS PE",
    "America/St_Johns": "NL",
  },
  AU: {
    "Australia/Sydney": "NSW ACT VIC TAS",
    "Australia/Brisbane": "QLD",
    "Australia/Adelaide": "SA",
    "Australia/Darwin": "NT",
    "Australia/Perth": "WA",
  },
  US: {
    "America/Los_Angeles": "CA NV OR WA",
    "America/Anchorage": "AK",
    "Pacific/Honolulu": "HI",
    "America/Phoenix": "AZ",
    "America/Denver": "CO ID MT NM UT WY",
    "America/Chicago": "AL AR IA IL KS LA MN MO MS ND NE OK SD TN TX WI",
    "America/New_York":
      "CT DC DE FL GA IN KY MA MD ME MI NC NH NJ NY OH PA RI SC VA VT WV",
  },
};

/** Null when we do not know the region. */
export function zoneOf({
  country,
  province,
}: Pick<Company, "country" | "province">): string | null {
  return (
    Object.entries(CLOCKS[country]).find(
      ([, regions]) => province && regions.split(" ").includes(province),
    )?.[0] ?? null
  );
}

const [OPENS, CLOSES] = [9, 17];

export function clockAt(zone: string, now: Date) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: zone,
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(now)
      .map(({ type, value }) => [type, value]),
  );
  const hour = Number(parts.hour);
  return {
    time: `${parts.hour}:${parts.minute}`,
    isOffice:
      !["Sat", "Sun"].includes(parts.weekday.slice(0, 3)) &&
      hour >= OPENS &&
      hour < CLOSES,
  };
}

/** Working hours there. Where we do not know the clock, the person decides. */
export const mayCall = (zone: string | null, now: Date): boolean =>
  !zone || clockAt(zone, now).isOffice;
