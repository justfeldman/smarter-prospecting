import type { Company, Findings } from "@/data/model";
import { store } from "@/data/store";
import { Unavailable, Web } from "./web";
import { researchWebsite } from "./website";

/**
 * Finds out about one company, or throws `Unavailable` with a reason to show. To add another
 * source or an AI, write another function of this type and use it in `researcher` below.
 */
export type Researcher = (company: Company) => Promise<Findings>;

const AT_ONCE = 6;

function websiteResearcher(): Researcher {
  const web = new Web();
  return async (company) => {
    if (!company.website) throw new Unavailable("No website is listed");
    return researchWebsite(web, company.website, company.name);
  };
}

const shared = globalThis as { researchRun?: Promise<void> };

/** Works through the queue in the background. Safe to call at any time. */
export function startResearch(): void {
  shared.researchRun ??= run().finally(() => {
    shared.researchRun = undefined;
    // Something may have joined the queue as the last worker stopped.
    if (store().queuedForResearch().length) startResearch();
  });
}

async function run(): Promise<void> {
  // A new one for each run, so robots.txt is read again.
  const researcher = websiteResearcher();
  const taken = new Set<string>();
  const work = async () => {
    for (;;) {
      const company = store()
        .queuedForResearch()
        .find(({ id }) => !taken.has(id));
      if (!company) return;
      taken.add(company.id);
      try {
        const findings = await researcher(company);
        store().saveFindings(company.id, findings, new Date());
      } catch (error) {
        if (!(error instanceof Unavailable)) console.error(error);
        store().saveUnavailable(
          company.id,
          error instanceof Unavailable
            ? error.message
            : "The site could not be understood",
          new Date(),
        );
      }
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, work));
}
