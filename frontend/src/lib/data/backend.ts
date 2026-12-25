import "server-only";
import { BACKEND_URL } from "@/lib/backend-url";
import type { Prospect } from "@/types";
import type { ApiCompany } from "@/types/research";

/** Companies added by users. Only their name, website and ticker are known. */
function toProspect(company: ApiCompany): Prospect {
  return {
    company: {
      slug: company.slug,
      name: company.name,
      isSample: false,
      website: company.website,
      industry: null,
      description: null,
      headquarters: null,
      foundedYear: null,
      ownership: null,
      primaryBank: null,
      locations: null,
      financials: [],
      financialsProvenance: null,
    },
    stage: "identified",
    fitScore: null,
    owner: null,
    nextStep: null,
    likelyNeeds: [],
  };
}

function get(path: string) {
  return fetch(`${BACKEND_URL}${path}`, {
    cache: "no-store",
    signal: AbortSignal.timeout(3000),
  });
}

/** Null when the backend cannot be reached. */
export async function listAddedProspects(): Promise<Prospect[] | null> {
  let response: Response;
  try {
    response = await get("/companies");
  } catch (error) {
    // Rethrow Next.js's own signals; only connection problems are expected here.
    if (error instanceof TypeError || error instanceof DOMException)
      return null;
    throw error;
  }
  if (!response.ok) return null;
  return ((await response.json()) as ApiCompany[]).map(toProspect);
}

export async function getAddedProspect(slug: string): Promise<Prospect | null> {
  const response = await get(`/companies/${encodeURIComponent(slug)}`);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Backend answered ${response.status}`);
  return toProspect((await response.json()) as ApiCompany);
}
