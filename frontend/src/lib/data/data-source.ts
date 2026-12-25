import type { DashboardSummary, Prospect, Signal } from "@/types";

/** Everything the UI can ask for. Implemented by the mock now, by the API later. */
export interface DataSource {
  getDashboardSummary(): Promise<DashboardSummary>;
  listProspects(): Promise<Prospect[]>;
  getProspect(slug: string): Promise<Prospect | null>;
  listSignals(companySlug: string): Promise<Signal[]>;
}
