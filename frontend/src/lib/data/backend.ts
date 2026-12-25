import "server-only";
import { BACKEND_URL } from "@/lib/backend-url";
import type { Prospect } from "@/types";
import type { Lead, News, PursuedCompany, Vertical } from "@/types/verticals";

/** Only what a directory or the person who added it stated is known. */
function toProspect(company: PursuedCompany): Prospect {
  return {
    company: {
      slug: company.slug,
      name: company.name,
      isSample: false,
      website: company.website,
      industry: company.industry,
      description: null,
      headquarters: company.location,
      foundedYear: null,
      ownership: null,
      primaryBank: null,
      phone: company.phone,
      employeeRange: company.employeeRange,
      locations: null,
      financials: [],
      financialsProvenance: null,
    },
    stage: company.stage,
    vertical:
      company.verticalSlug && company.verticalName
        ? { slug: company.verticalSlug, name: company.verticalName }
        : null,
    fitScore: null,
    owner: null,
    nextStep: null,
    likelyNeeds: [],
    ownership: company.ownership,
  };
}

function get(path: string) {
  return fetch(`${BACKEND_URL}${path}`, {
    cache: "no-store",
    signal: AbortSignal.timeout(3000),
  });
}

/** Null when the backend cannot be reached. */
async function load<T>(path: string): Promise<T | null> {
  let response: Response;
  try {
    response = await get(path);
  } catch (error) {
    // Rethrow Next.js's own signals; only connection problems are expected here.
    if (error instanceof TypeError || error instanceof DOMException)
      return null;
    throw error;
  }
  return response.ok ? ((await response.json()) as T) : null;
}

export const listVerticals = () => load<Vertical[]>("/verticals");
export const listPursued = () => load<PursuedCompany[]>("/prospects");
export const listLeads = (vertical: string) =>
  load<Lead[]>(`/verticals/${encodeURIComponent(vertical)}/leads`);

export const getVerticalNews = (vertical: string) =>
  load<News>(`/verticals/${encodeURIComponent(vertical)}/news`);
export const getProspectNews = (slug: string) =>
  load<News>(`/prospects/${encodeURIComponent(slug)}/news`);

export async function getAddedProspect(slug: string): Promise<Prospect | null> {
  const response = await get(`/prospects/${encodeURIComponent(slug)}`);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Backend answered ${response.status}`);
  return toProspect((await response.json()) as PursuedCompany);
}
