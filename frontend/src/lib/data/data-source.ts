import type { DashboardSummary, Prospect, ProspectList, Signal } from "@/types";

/** Everything pages can ask for on the server. */
export interface DataSource {
  getDashboardSummary(): Promise<DashboardSummary>;
  listProspects(): Promise<ProspectList>;
  getProspect(slug: string): Promise<Prospect | null>;
  listSignals(companySlug: string): Promise<Signal[]>;
  /** Slugs known at build time. */
  sampleSlugs(): string[];
}
