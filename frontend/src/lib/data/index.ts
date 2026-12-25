import {
  getAddedProspect,
  getProspectNews,
  getVerticalNews,
  listLeads,
  listPursued,
  listVerticals,
} from "./backend";
import type { DataSource } from "./data-source";
import { sampleProspects } from "./mock/prospects";
import { sampleSignals } from "./mock/signals";

const signals = [...sampleSignals].sort((a, b) =>
  b.occurredOn.localeCompare(a.occurredOn),
);

/** Verticals, leads and real companies from the backend, plus the fictional samples. */
export const dataSource: DataSource = {
  listVerticals,
  listLeads,
  listPursued,
  getVerticalNews,
  getProspectNews,
  listSamples: () => sampleProspects,
  async getProspect(slug) {
    return (
      sampleProspects.find((p) => p.company.slug === slug) ??
      getAddedProspect(slug)
    );
  },
  async listSignals(companySlug) {
    return signals.filter((s) => s.companySlug === companySlug);
  },
};
