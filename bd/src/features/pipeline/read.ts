import type { Store } from "@/data/app-store";
import type { Company, Contact, FitSummary, Pipeline } from "@/data/model";
import { type Step, stepOf } from "./steps";

export type Prospect = {
  company: Company;
  step: Step;
  pipeline: Pipeline | undefined;
  lead: Contact | null;
  refusesEmail: boolean;
  score: number | null;
  ownerId: string | null;
};

/** Everybody we work on, each with one status. */
export async function readPipeline(
  saved: Store,
  /** For a page that has read them already, because that takes a while. */
  scored?: Record<string, FitSummary>,
): Promise<Prospect[]> {
  const pipelines = await saved.pipelines();
  const summaries = await saved.summaries();
  const messages = await saved.linkedIn();
  const owners = await saved.owners();
  const fits = scored ?? (await saved.fits());
  const companies = await saved.savedCompanies();
  const known = new Set(companies.map(({ id }) => id));
  // A message can be written to somebody who is on no list.
  for (const [id, { status }] of Object.entries(messages)) {
    if (known.has(id) || !["draft", "approved"].includes(status)) continue;
    const company = await saved.company(id);
    if (company) companies.push(company);
  }
  return companies.map((company) => {
    const { id } = company;
    const summary = summaries[id];
    return {
      company,
      pipeline: pipelines[id],
      step: stepOf(company, pipelines[id], summary, messages[id]),
      lead: summary?.lead ?? null,
      refusesEmail: !!summary?.refusesEmail,
      score: fits[id]?.score ?? null,
      ownerId: owners[id] ?? null,
    };
  });
}
