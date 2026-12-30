"use server";

import type { Store } from "@/data/app-store";
import type { Company } from "@/data/model";
import { store } from "@/data/store";
import type { What } from "@/features/checkin/understand";
import { personAt } from "@/features/linkedin/pick";
import { cardOf, type NearCard } from "@/features/near/card";
import {
  closest,
  countriesAt,
  type Place,
  placesFor,
  type Point,
  ROAD,
} from "@/features/near/places";
import { byCompany } from "@/features/outreach/campaign";
import { CHAIN } from "@/lib/segments";
import { COUNTRY_KEYS, type Country } from "@/lib/countries";
import { removeFromList, saveToList } from "./actions";
import { saveCheckIn } from "./check-in-actions";

const SHOWN = 30;

async function businesses(saved: Store, countries: readonly Country[]) {
  const all: Company[] = [];
  for (const country of countries)
    // Not push(...): there are too many for one call.
    for (const company of await saved.companies(country)) all.push(company);
  return all;
}

export async function findPlaces(typed: string): Promise<Place[]> {
  const saved = await store();
  return placesFor(
    String(typed).slice(0, 80),
    await businesses(saved, COUNTRY_KEYS),
  );
}

export type Near = "all" | "named" | "best";

/** Businesses around a point that is used for this answer and not kept. */
export async function findNear(
  { lat, lng }: Point,
  show: Near,
): Promise<NearCard[]> {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return [];
  const saved = await store();
  const fits = await saved.fits();
  const pipelines = await saved.pipelines();
  const contacts = byCompany(await saved.contacts());
  const card = (company: Company) =>
    cardOf(
      company,
      contacts.get(company.id) ?? [],
      fits[company.id],
      pipelines[company.id],
    );
  const all = (await businesses(saved, countriesAt({ lat, lng }))).filter(
    ({ id, locations }) =>
      locations < CHAIN &&
      !["client", "notFit"].includes(pipelines[id]?.stage ?? "") &&
      (show !== "best" || fits[id]?.priority === "high") &&
      (show !== "named" || !!personAt(contacts.get(id) ?? [])),
  );
  return closest({ lat, lng }, all, SHOWN).map(card);
}

export async function addToRoad(companyId: string): Promise<void> {
  await saveToList(ROAD, [String(companyId)]);
}

/** Takes a business off the list. */
export async function leaveRoad(companyId: string): Promise<void> {
  const saved = await store();
  const list = (await saved.lists()).find(
    ({ name, isDaily }) => name === ROAD && !isDaily,
  );
  if (list) await removeFromList(list.id, String(companyId));
}

/** Records what came of a visit or a call. Without a day to come back, the business is done. */
export async function saveFeedback(entry: {
  companyId: string;
  isVisit: boolean;
  what: What;
  text: string;
  followUp: string | null;
}): Promise<{ error?: string }> {
  const { isVisit, ...rest } = entry;
  const answer = await saveCheckIn({ ...rest, byPhone: !isVisit, isVisit });
  if (!answer.error && !entry.followUp) await leaveRoad(entry.companyId);
  return answer;
}
