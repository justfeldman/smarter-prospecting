"use server";

import { store } from "@/data/store";
import { today } from "@/data/today";
import { contactTrends, outcomes } from "@/features/learning/learn";
import { personAt } from "@/features/linkedin/pick";
import { ROAD } from "@/features/near/places";
import { readLog } from "@/features/news/log";
import { byCompany } from "@/features/outreach/campaign";
import {
  type Need,
  NEEDS,
  type Spot,
  spotlight,
} from "@/features/spotlight/rank";
import { isCountry } from "@/lib/countries";

const SHOWN = 10;

/** The most interesting businesses of a country that nobody works on yet. */
export async function loadSpotlight(
  country: string,
  needs: Need[],
): Promise<{ spots: Spot[]; matching: number }> {
  if (!isCountry(country)) throw new Error("Unknown country");
  const saved = await store();
  const day = today();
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
  return spotlight(
    {
      companies: await saved.companies(country),
      fits,
      pipelines,
      personOf: (id) => personAt(contacts.get(id) ?? []),
      refuses: (id) => !!summaries[id]?.refusesEmail,
      isTaken: (id) => taken.has(id),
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
    needs.filter((need) => Object.hasOwn(NEEDS, need)),
    SHOWN,
  );
}
