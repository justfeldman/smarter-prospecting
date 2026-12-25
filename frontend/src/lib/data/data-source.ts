import type { Prospect, Signal } from "@/types";
import type { Lead, News, PursuedCompany, Vertical } from "@/types/verticals";

/** Everything pages can ask for on the server. Lists are null when the backend is unreachable. */
export interface DataSource {
  listVerticals(): Promise<Vertical[] | null>;
  listLeads(vertical: string): Promise<Lead[] | null>;
  /** Real companies being pursued, those with a reason to call first. */
  listPursued(): Promise<PursuedCompany[] | null>;
  /** The bundled fictional companies. */
  listSamples(): Prospect[];
  getProspect(slug: string): Promise<Prospect | null>;
  /** Events of the fictional companies. */
  listSignals(companySlug: string): Promise<Signal[]>;
  /** News naming a vertical's potential leads and prospects. */
  getVerticalNews(vertical: string): Promise<News | null>;
  getProspectNews(slug: string): Promise<News | null>;
}
