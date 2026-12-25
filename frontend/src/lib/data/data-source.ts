import type { Prospect, Signal } from "@/types";
import type { Lead, PursuedCompany, Vertical } from "@/types/verticals";

/** Everything pages can ask for on the server. Lists are null when the backend is unreachable. */
export interface DataSource {
  listVerticals(): Promise<Vertical[] | null>;
  listLeads(vertical: string): Promise<Lead[] | null>;
  /** Real companies being pursued, those with a reason to call first. */
  listPursued(): Promise<PursuedCompany[] | null>;
  /** The bundled fictional companies. */
  listSamples(): Prospect[];
  getProspect(slug: string): Promise<Prospect | null>;
  listSignals(companySlug: string): Promise<Signal[]>;
}
