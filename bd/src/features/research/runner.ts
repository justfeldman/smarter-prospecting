import type { Company, Evidence, Findings } from "@/data/model";
import type { Store } from "@/data/app-store";
import { localStore } from "@/data/store";
import { CHECK, FULL, type Method } from "@platform/research.ts";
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

/** Full readings of the companies picked for outreach. Safe to call at any time; ends when the queue is empty. */
export function startResearch(): Promise<void> {
  return start(FULL, 6, {
    job: websiteResearcher,
    save: (store, id, findings) => store.saveFindings(id, findings, new Date()),
    fail: (store, id, reason) => store.saveUnavailable(id, reason, new Date()),
  });
}

/** Home pages only, for scoring. Each company is a different site, so many can be read at once. */
export function startChecks(): Promise<void> {
  return start(CHECK, 16, {
    job: websiteChecker,
    save: (store, id, evidence) =>
      store.saveCheck(id, { evidence }, new Date()),
    fail: (store, id, reason) => store.saveCheck(id, { reason }, new Date()),
  });
}

type Work<T> = {
  job: (web: Web) => (company: Company) => Promise<T>;
  save: (store: Store, id: string, result: T) => Promise<void>;
  fail: (store: Store, id: string, reason: string) => Promise<void>;
};

/** The websites being read at this moment. */
export const readingNow = (): string[] => [...(shared.reading?.values() ?? [])];

const shared = globalThis as {
  reading?: Map<string, string>;
  runs?: Map<Method, { again: boolean; done: Promise<void> }>;
};

/** Works through a queue in the background, once at a time. */
function start<T>(
  method: Method,
  atOnce: number,
  work: Work<T>,
): Promise<void> {
  const runs = (shared.runs ??= new Map());
  const running = runs.get(method);
  if (running) {
    // Something may join the queue as the last worker stops.
    running.again = true;
    return running.done;
  }
  const state = { again: true, done: Promise.resolve() };
  runs.set(method, state);
  state.done = (async () => {
    try {
      const store = await localStore();
      while (state.again) {
        state.again = false;
        await run(store, method, atOnce, work);
        await store.takeStock();
      }
    } catch (error) {
      // What is left waits in the queue for the next start.
      console.error(error);
    } finally {
      runs.delete(method);
    }
  })();
  return state.done;
}

async function run<T>(
  store: Store,
  method: Method,
  atOnce: number,
  { job, save, fail }: Work<T>,
): Promise<void> {
  // A new one for each run, so robots.txt is read again.
  const read = job(new Web());
  const taken = new Set<string>();
  const next = async () => {
    for (;;) {
      const company = await store.nextInQueue(method, [...taken]);
      // Another worker may have taken it while we waited for the answer.
      if (company && taken.has(company.id)) continue;
      if (company) taken.add(company.id);
      return company;
    }
  };
  const worker = async () => {
    for (let company = await next(); company; company = await next()) {
      const { id } = company;
      const reading = (shared.reading ??= new Map());
      reading.set(`${method} ${id}`, company.name);
      let found: { result: T } | { reason: string };
      try {
        found = { result: await read(company) };
      } catch (error) {
        if (!(error instanceof Unavailable)) console.error(error);
        found = {
          reason:
            error instanceof Unavailable
              ? error.message
              : "The site could not be understood",
        };
      } finally {
        reading.delete(`${method} ${id}`);
      }
      if ("result" in found)
        try {
          await save(store, id, found.result);
          continue;
        } catch (error) {
          // One odd site must not stop the rest.
          console.error(error);
          found = { reason: "The site could not be understood" };
        }
      await fail(store, id, found.reason);
    }
  };
  await Promise.all(Array.from({ length: atOnce }, worker));
}
