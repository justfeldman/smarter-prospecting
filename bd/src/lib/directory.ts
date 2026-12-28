/**
 * The City of Mississauga's open Business Directory. Businesses choose to be listed, so it is not
 * complete. Its terms allow any lawful use:
 * https://www.arcgis.com/sharing/rest/content/items/961c790805c14d8da258ec91bf4117e3/data
 */
import { createHash } from "node:crypto";

const LAYER =
  "https://services6.arcgis.com/hM5ymMLbxIyWTjn2/arcgis/rest/services/2025_Mississauga_Business_Directory/FeatureServer/0/query";
const PAGE = 2000;

export type Listing = {
  id: string;
  name: string;
  naics: number | null;
  activity: string | null;
  staff: string | null;
  phone: string | null;
  website: string | null;
  email: string | null;
  address: string;
  area: string | null;
  lng: number;
  lat: number;
};

type Feature = {
  attributes: Record<string, unknown>;
  geometry?: { x?: unknown; y?: unknown };
};

export async function fetchDirectory(): Promise<Listing[]> {
  const listings = new Map<string, Listing>();
  for (let offset = 0; ;) {
    const query = new URLSearchParams({
      where: "1=1",
      outFields:
        "BusinessName,EmplRange,NAICSCode,NAICSDescription,BusinessPhone,Email,WebAddress,StreetAddress,UnitNo,PostalCode,CHArea",
      returnGeometry: "true",
      outSR: "4326",
      orderByFields: "OBJECTID",
      resultOffset: String(offset),
      resultRecordCount: String(PAGE),
      f: "json",
    });
    const response = await fetch(`${LAYER}?${query}`, {
      signal: AbortSignal.timeout(30_000),
    });
    // The service reports its own errors with status 200 and no features.
    const page = response.ok ? await response.json() : null;
    if (!Array.isArray(page?.features)) {
      throw new Error("The business directory could not be read");
    }
    for (const feature of page.features as Feature[]) {
      const listing = parseListing(feature);
      if (listing && !listings.has(listing.id))
        listings.set(listing.id, listing);
    }
    offset += page.features.length;
    if (!page.features.length || !page.exceededTransferLimit) break;
  }
  if (!listings.size) throw new Error("The business directory was empty");
  return [...listings.values()];
}

export function parseListing({
  attributes,
  geometry,
}: Feature): Listing | null {
  const text = (field: string) => {
    const value = String(attributes[field] ?? "")
      .replace(/\s+/g, " ")
      .trim();
    return value && !/^n\/?a$/i.test(value) ? value : null;
  };
  const name = text("BusinessName");
  const street = text("StreetAddress");
  const [lng, lat] = [geometry?.x, geometry?.y];
  if (!name || !street || typeof lng !== "number" || typeof lat !== "number") {
    return null;
  }
  const unit = text("UnitNo");
  const address = [
    titleCase(street),
    unit && `Unit ${unit}`,
    `Mississauga, ON${text("PostalCode") ? ` ${text("PostalCode")}` : ""}`,
  ]
    .filter(Boolean)
    .join(", ");
  return {
    // The directory's row numbers change each year; a name at an address does not.
    id: createHash("sha256")
      .update(`${name}|${street}|${unit ?? ""}`.toLowerCase())
      .digest("hex")
      .slice(0, 16),
    name,
    naics: Number(attributes.NAICSCode) || null,
    activity: text("NAICSDescription"),
    staff: text("EmplRange"),
    phone: text("BusinessPhone"),
    website: websiteOf(text("WebAddress")),
    email: emailOf(text("Email")),
    address,
    area: areaOf(text("CHArea")),
    lng,
    lat,
  };
}

/** The website field sometimes holds a survey note such as "Manager not in". */
function websiteOf(text: string | null): string | null {
  const host = text?.replace(/^https?:\/\//i, "").replace(/\/+$/, "");
  return host && /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}(\/\S*)?$/i.test(host)
    ? `http://${host}`
    : null;
}

/** Webmail addresses are often somebody's personal one, so they are left out. */
function emailOf(text: string | null): string | null {
  const email = text?.toLowerCase();
  if (!email || !/^[\w.+'-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(email))
    return null;
  return /@(gmail|googlemail|hotmail|outlook|live|msn|yahoo|ymail|icloud|me|aol|rogers|bell|bellnet|sympatico|cogeco|primus|on\.aibn|protonmail|proton)\./.test(
    email,
  )
    ? null
    : email;
}

/** Turns the city's planning names, such as "DT Core" or "Dixie EA", into plain ones. */
function areaOf(text: string | null): string | null {
  return (
    text
      ?.replace(/^DT\b/, "Downtown")
      .replace(/\b(EA|CC|NHD|CN|MN|SPA)\b/g, "")
      .replace(/\s+/g, " ")
      .trim() || null
  );
}

function titleCase(text: string): string {
  return text
    .toLowerCase()
    .replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
}
