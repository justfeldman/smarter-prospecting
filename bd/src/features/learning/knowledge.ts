import type { Store } from "@/data/app-store";
import type { Company } from "@/data/model";
import { COUNTRY_KEYS } from "@/lib/countries";
import { outcomes, rankAreas } from "./learn";

/** All companies of all countries, and what is known about them. */
export async function knowledge(store: Store) {
  const companies: Company[] = [];
  for (const country of COUNTRY_KEYS)
    // Not push(...): there are too many for one call.
    for (const company of await store.companies(country))
      companies.push(company);
  const fits = await store.fits();
  const pipelines = await store.pipelines();
  // Somebody we wrote to may have left the directory since.
  const results = outcomes(
    await store.savedCompanies(),
    await store.allTouches(),
    pipelines,
    new Date().toISOString(),
  );
  const rounds = await store.rounds();
  const areas = rankAreas(
    companies,
    await store.regions(),
    fits,
    results,
    rounds,
  );
  return { rounds, companies, fits, pipelines, results, areas };
}
