import type { Company, Evidence, Findings } from "@/data/model";
import { store } from "@/data/store";
import { Unavailable, Web } from "./web";
import { checkWebsite, researchWebsite } from "./website";

/**
 * Finds out about one company, or throws `Unavailable` with a reason to show. To add another
 * source or an AI, write another function of this type and use it in `startResearch` below.
 */
export type Researcher = (company: Company) => Promise<Findings>;

const websiteResearcher =
  (web: Web): Researcher =>
  (company) =>
    researchWebsite(web, websiteOf(company), company.name);

const websiteChecker =
  (web: Web) =>
  (company: Company): Promise<Evidence[]> =>
    checkWebsite(web, websiteOf(company), company.name);

function websiteOf(company: Company): string {
  if (!company.website) throw new Unavailable("No website is listed");
  return company.website;
}

/** Full readings of the companies picked for outreach. Safe to call at any time. */
export function startResearch(): void {
  start("research", 6, () => store().queuedForResearch(), {
    job: websiteResearcher,
    save: (id, findings) => store().saveFindings(id, findings, new Date()),
    fail: (id, reason) => store().saveUnavailable(id, reason, new Date()),
  });
}

/** Home pages only, for scoring. Each company is a different site, so many can be read at once. */
export function startChecks(): void {
  start("checks", 16, () => store().queuedForCheck(), {
    job: websiteChecker,
    save: (id, evidence) => store().saveCheck(id, { evidence }, new Date()),
    fail: (id, reason) => store().saveCheck(id, { reason }, new Date()),
  });
}

type Work<T> = {
  job: (web: Web) => (company: Company) => Promise<T>;
  save: (id: string, result: T) => void;
  fail: (id: string, reason: string) => void;
};

const shared = globalThis as { runs?: Map<string, Promise<void>> };

/** Works through a queue in the background, once at a time. */
function start<T>(
  name: string,
  atOnce: number,
  queue: () => Company[],
  work: Work<T>,
): void {
  const runs = (shared.runs ??= new Map());
  if (runs.has(name)) return;
  runs.set(
    name,
    run(atOnce, queue, work).finally(() => {
      runs.delete(name);
      // Something may have joined the queue as the last worker stopped.
      if (queue().length) start(name, atOnce, queue, work);
    }),
  );
}

async function run<T>(
  atOnce: number,
  queue: () => Company[],
  { job, save, fail }: Work<T>,
): Promise<void> {
  // A new one for each run, so robots.txt is read again.
  const read = job(new Web());
  const taken = new Set<string>();
  const worker = async () => {
    for (;;) {
      const company = queue().find(({ id }) => !taken.has(id));
      if (!company) return;
      taken.add(company.id);
      try {
        save(company.id, await read(company));
      } catch (error) {
        if (!(error instanceof Unavailable)) console.error(error);
        fail(
          company.id,
          error instanceof Unavailable
            ? error.message
            : "The site could not be understood",
        );
      }
    }
  };
  await Promise.all(Array.from({ length: atOnce }, worker));
}
