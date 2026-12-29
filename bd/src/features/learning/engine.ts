/**
 * The engine that grows the database by itself. A round learns from everything so far, chooses an area, opens it
 * if its businesses are not here yet, reads websites there, and passes the best companies to the campaign. What
 * comes of them decides the rounds after it. It never sends anything: a person approves every email.
 */
import { backUpWhenDue } from "@platform/backup.ts";
import { appUrl } from "@platform/session.ts";
import { platform } from "@platform/setup.ts";
import { fetchDirectory } from "@/data/directory";
import type { Round } from "@/data/model";
import { localStore, memberStores } from "@/data/store";
import { syncUser } from "@/features/connections/sync";
import {
  AI_PICKS,
  byCompany,
  pickAudience,
} from "@/features/outreach/campaign";
import { startChecks, startResearch } from "@/features/research/runner";
import { COUNTRIES, type Country, regionName } from "@/lib/countries";
import { areaName, decide, likeliestFirst, pickUnread } from "./learn";
import { knowledge } from "./knowledge";

/** Websites read in a round. */
export const SITES = 200;
const LOOK_EVERY = 5 * 60_000;
const DAY = 86_400_000;

const shared = globalThis as {
  growth?: { step: string | null; timer?: NodeJS.Timeout };
};
const state = (shared.growth ??= { step: null });

/** What the running round is doing, or null between rounds. */
export const currentStep = () => state.step;

/** Puts one region's businesses in the database. */
async function open(country: Country, region: string): Promise<void> {
  state.step = `Getting the businesses of ${regionName(country, region)}, ${COUNTRIES[country].label}`;
  const store = await localStore();
  await store.replaceDirectory(
    await fetchDirectory(country, region),
    new Date(),
  );
}

/** Opens a region that a person chose, unless the engine is busy. */
export async function openRegion(
  country: Country,
  region: string,
): Promise<void> {
  if (state.step) return;
  try {
    await open(country, region);
  } finally {
    state.step = null;
  }
}

/** Runs one round, unless one is running. Returns what it did, or null. */
export async function runRound(): Promise<Round | null> {
  if (state.step) return null;
  state.step = "Learning from what happened so far";
  try {
    const store = await localStore();
    const before = await knowledge(store);
    const decision = decide(before.areas, before.rounds);
    if (!decision) return null;
    const { area, reason, isNewGround } = decision;
    const round: Round = {
      at: "",
      country: area.country,
      region: area.region,
      segment: area.segment,
      reason,
      isNewGround,
      sites: 0,
      strong: 0,
      people: 0,
      picked: 0,
      problem: null,
    };
    try {
      let { companies } = before;
      if (!area.isOpen) {
        await open(area.country, area.region);
        companies = await store.companies(area.country);
      }
      const chosen = pickUnread(companies, area, before.fits, SITES);
      const ids = chosen.map(({ id }) => id);
      state.step = `Reading ${ids.length} websites: ${areaName(area)}`;
      await store.queueChecks(ids);
      await startChecks();
      const checked = await store.fits();
      round.sites = ids.filter((id) => checked[id]?.priority).length;
      const strong = ids.filter((id) => checked[id]?.priority === "high");
      round.strong = strong.length;

      state.step = `Looking for names at ${strong.length} strong fits: ${areaName(area)}`;
      await store.queueResearch(strong);
      await startResearch();
      const contacts = byCompany(await store.contacts());
      const summaries = await store.summaries();
      round.people = strong.filter(
        (id) => summaries[id]?.hasDecisionMaker,
      ).length;
      const picks = likeliestFirst(
        pickAudience(
          chosen,
          await store.fits(),
          contacts,
          summaries,
          await store.pipelines(),
          SITES,
        ),
        before.results,
      );
      round.picked = await store.addToList(
        await store.createList(AI_PICKS),
        picks.map(({ id }) => id),
      );
    } catch (error) {
      console.error(error);
      round.problem = "It stopped halfway. The next round tries again.";
    }
    round.at = new Date().toISOString();
    await store.saveRound(round);
    return round;
  } finally {
    state.step = null;
  }
}

/** Whether another round is due, going by the pace. */
export function isRoundDue(
  latest: string | undefined,
  roundsPerDay: number,
  now: number,
): boolean {
  return !latest || now - Date.parse(latest) >= DAY / roundsPerDay;
}

async function look(): Promise<void> {
  // Only a shared copy: on their own computer, people copy the folder.
  if (appUrl()) await platform().then(backUpWhenDue).catch(console.error);
  // Answers first, so that the next round learns from them.
  const store = await localStore();
  for (const member of await memberStores()) await syncUser(member);
  const { isOn, roundsPerDay } = await store.growth();
  if (!isOn) return;
  const [latest] = await store.rounds();
  if (isRoundDue(latest?.at, roundsPerDay, Date.now())) await runRound();
}

/** Looks now and every few minutes whether a round is due. Runs as long as the app does. */
export function startEngine(): void {
  const again = () => void look().catch(console.error);
  state.timer ??= setInterval(again, LOOK_EVERY);
  again();
}
