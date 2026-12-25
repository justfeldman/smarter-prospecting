import { HIGH_FIT_SCORE } from "@/lib/fit";
import { PROSPECT_STAGES, type ProspectStage } from "@/types";
import { getAddedProspect, listAddedProspects } from "./backend";
import type { DataSource } from "./data-source";
import { sampleProspects } from "./mock/prospects";
import { sampleSignals } from "./mock/signals";

/** Fixed so that sample "recent" activity never goes stale. */
const SAMPLE_AS_OF = "2026-12-18";
const DAY_MS = 86_400_000;

const signals = [...sampleSignals].sort((a, b) =>
  b.occurredOn.localeCompare(a.occurredOn),
);

function daysBeforeAsOf(date: string) {
  return (Date.parse(SAMPLE_AS_OF) - Date.parse(date)) / DAY_MS;
}

/** The fictional sample companies, plus companies added through the backend. */
export const dataSource: DataSource = {
  async getDashboardSummary() {
    const { prospects, incomplete } = await this.listProspects();
    const stageCounts = Object.fromEntries(
      PROSPECT_STAGES.map((stage) => [
        stage,
        prospects.filter((p) => p.stage === stage).length,
      ]),
    ) as Record<ProspectStage, number>;

    return {
      incomplete,
      asOf: SAMPLE_AS_OF,
      prospectCount: prospects.length,
      highFitCount: prospects.filter((p) => (p.fitScore ?? 0) >= HIGH_FIT_SCORE)
        .length,
      qualifiedOrLaterCount:
        stageCounts.qualified + stageCounts.outreach + stageCounts.engaged,
      signalsLast7Days: signals.filter((s) => daysBeforeAsOf(s.occurredOn) < 7)
        .length,
      stageCounts,
      priorityProspects: prospects
        .filter((p) => p.fitScore !== null && p.stage !== "engaged")
        .slice(0, 6),
      recentSignals: signals.slice(0, 4),
    };
  },
  async listProspects() {
    const added = await listAddedProspects();
    return {
      prospects: [...sampleProspects, ...(added ?? [])].sort(
        (a, b) => (b.fitScore ?? -1) - (a.fitScore ?? -1),
      ),
      incomplete: added === null,
    };
  },
  async getProspect(slug) {
    return (
      sampleProspects.find((p) => p.company.slug === slug) ??
      getAddedProspect(slug)
    );
  },
  async listSignals(companySlug) {
    return signals.filter((s) => s.companySlug === companySlug);
  },
  sampleSlugs() {
    return sampleProspects.map((p) => p.company.slug);
  },
};
