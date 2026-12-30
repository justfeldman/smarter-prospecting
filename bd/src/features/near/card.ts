import type { Company, Contact, FitSummary, Pipeline } from "@/data/model";
import { personAt } from "@/features/linkedin/pick";
import { PINS, pinOf } from "@/features/outreach/plan";
import type { Point } from "./places";

/** What somebody at the door needs to know about a business. */
export type NearCard = Point & {
  id: string;
  name: string;
  address: string;
  activity: string | null;
  person: string | null;
  title: string | null;
  phone: string | null;
  fit: FitSummary | undefined;
  /** What we did with them before, or null when nothing. */
  before: string | null;
};

export function cardOf(
  company: Company,
  contacts: readonly Contact[],
  fit: FitSummary | undefined,
  pipeline: Pipeline | undefined,
): NearCard {
  const person = personAt(contacts);
  const pin = pinOf(pipeline);
  return {
    id: company.id,
    name: company.name,
    address: company.address,
    activity: company.activity,
    lat: company.lat,
    lng: company.lng,
    person: person?.name ?? null,
    title: person?.title ?? null,
    phone: person?.phone ?? company.phone,
    fit,
    before: pin === "none" ? null : PINS[pin].label,
  };
}
