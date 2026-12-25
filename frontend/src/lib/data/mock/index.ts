import { HIGH_FIT_SCORE } from "@/lib/fit";
import { PROSPECT_STAGES, type ProspectStage } from "@/types";
import type { DataSource } from "../data-source";
import { prospects } from "./prospects";
import { signals } from "./signals";

/** Fixed so that sample "recent" activity never goes stale. */
const AS_OF = "2026-12-18";
const DAY_MS = 86_400_000;

const byFit = [...prospects].sort((a, b) => b.fitScore - a.fitScore);
const byDate = [...signals].sort((a, b) =>
  b.occurredOn.localeCompare(a.occurredOn),
);

function daysBeforeAsOf(date: string) {
  return (Date.parse(AS_OF) - Date.parse(date)) / DAY_MS;
}

export const mockDataSource: DataSource = {
  async getDashboardSummary() {
    const stageCounts = Object.fromEntries(
      PROSPECT_STAGES.map((stage) => [
        stage,
        prospects.filter((p) => p.stage === stage).length,
      ]),
    ) as Record<ProspectStage, number>;

    return {
      asOf: AS_OF,
      prospectCount: prospects.length,
      highFitCount: prospects.filter((p) => p.fitScore >= HIGH_FIT_SCORE)
        .length,
      qualifiedOrLaterCount:
        stageCounts.qualified + stageCounts.outreach + stageCounts.engaged,
      signalsLast7Days: signals.filter((s) => daysBeforeAsOf(s.occurredOn) < 7)
        .length,
      stageCounts,
      priorityProspects: byFit.filter((p) => p.stage !== "engaged").slice(0, 6),
      recentSignals: byDate.slice(0, 4),
    };
  },
  async listProspects() {
    return byFit;
  },
  async getProspect(slug) {
    return prospects.find((p) => p.company.slug === slug) ?? null;
  },
  async listSignals(companySlug) {
    return byDate.filter((s) => s.companySlug === companySlug);
  },
};
