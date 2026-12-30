"use server";

import { refresh } from "next/cache";
import type { Store } from "@/data/app-store";
import type { Company } from "@/data/model";
import { store } from "@/data/store";
import { today } from "@/data/today";
import {
  type Asked,
  matchesAsk,
  saysOf,
  townsOf,
  understandAsk,
} from "@/features/find/ask";
import { contactTrends, outcomes } from "@/features/learning/learn";
import { personAt } from "@/features/linkedin/pick";
import { ROAD } from "@/features/near/places";
import { readLog } from "@/features/news/log";
import { byCompany } from "@/features/outreach/campaign";
import {
  type Need,
  NEED_KEYS,
  NEEDS,
  type Spot,
  spotlight,
} from "@/features/spotlight/rank";
import { COUNTRY_KEYS, type Country, isCountry } from "@/lib/countries";

const SHOWN = 25;
/** As many as one check of the fit takes. */
const TO_CHECK = 200;

export type Found = {
  country: Country;
  spots: Spot[];
  /** Businesses that can be ranked. */
  matching: number;
  /** All that fit the request, ranked or not. */
  total: number;
  /** Of those, whose website nobody has read. */
  unchecked: string[];
  uncheckedTotal: number;
  says: string[];
  notes: string[];
};

async function understood(
  saved: Store,
  text: string,
  country: Country,
): Promise<Asked | null> {
  if (!text) return null;
  const all: Company[] = [];
  for (const key of COUNTRY_KEYS)
    // Not push(...): there are too many for one call.
    for (const company of await saved.companies(key)) all.push(company);
  return understandAsk(text, townsOf(all), country);
}

/** The best businesses that nobody works on yet: of a country, or of what somebody asked for. */
export async function findProspects(
  from: string,
  needs: Need[],
  typed = "",
): Promise<Found> {
  if (!isCountry(from)) throw new Error("Unknown country");
  const saved = await store();
  const day = today();
  const asked = await understood(
    saved,
    String(typed).trim().slice(0, 300),
    from,
  );
  const country = asked?.country ?? from;
  const taken = new Set<string>();
  for (const { id, name, isDaily } of await saved.lists())
    if (isDaily ? name === day : name === ROAD)
      for (const company of (await saved.list(id))?.companies ?? [])
        taken.add(company.id);
  const fits = await saved.fits();
  const pipelines = await saved.pipelines();
  const contacts = byCompany(await saved.contacts());
  const summaries = await saved.summaries();
  const { articles } = await readLog(saved);
  const companies = (await saved.companies(country)).filter(
    (company) => !asked || matchesAsk(company, asked),
  );
  const unchecked = companies.filter(({ id }) => !fits[id]);
  const wanted = NEED_KEYS.filter(
    (need) =>
      (needs.includes(need) && Object.hasOwn(NEEDS, need)) ||
      asked?.needs.includes(need),
  );
  return {
    country,
    total: companies.length,
    unchecked: unchecked
      .toSorted((a, b) => (a.id < b.id ? -1 : 1))
      .slice(0, TO_CHECK)
      .map(({ id }) => id),
    uncheckedTotal: unchecked.length,
    says: asked ? saysOf(asked) : [],
    notes: asked?.notes ?? [],
    ...spotlight(
      {
        companies,
        fits,
        pipelines,
        personOf: (id) => personAt(contacts.get(id) ?? []),
        refuses: (id) => !!summaries[id]?.refusesEmail,
        isTaken: (id) => taken.has(id) || pipelines[id]?.stage === "ready",
        articles,
        trends: contactTrends(
          outcomes(
            await saved.savedCompanies(),
            await saved.allTouches(),
            pipelines,
            new Date().toISOString(),
          ),
          contacts,
          fits,
        ),
        today: day,
      },
      wanted,
      SHOWN,
      { isAsked: !!asked, agencies: !!asked?.segments.includes("agency") },
    ),
  };
}

/** Somebody chose this business: it is ready to contact and shows up in Reach out. */
export async function choose(companyId: string): Promise<void> {
  await (await store()).saveStage(String(companyId), "ready");
  refresh();
}
