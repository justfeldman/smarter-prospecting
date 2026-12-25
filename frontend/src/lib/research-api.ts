import type {
  ResearchProvider,
  ResearchRun,
  ResearchRunSummary,
} from "@/types/research";
import type { ProspectStage } from "@/types";
import type { Ownership, OwnershipCorrection } from "@/types/ownership";
import type {
  Classification,
  Lead,
  LeadDecision,
  PursuedCompany,
} from "@/types/verticals";
import { isActive } from "./research";

/** Browser calls to the backend, through the /api rewrite in next.config.ts. */

const UNAVAILABLE =
  "The research service is not responding. Check that the backend is running.";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, init);
  } catch {
    throw new Error(UNAVAILABLE);
  }
  if (response.status === 204) return undefined as T;
  if (response.ok) return response.json() as Promise<T>;
  if (response.status >= 500) throw new Error(UNAVAILABLE);

  const { detail } = (await response.json()) as {
    detail: string | { msg: string }[];
  };
  throw new Error(
    typeof detail === "string"
      ? detail
      : detail.map((d) => d.msg.replace(/^Value error, /, "")).join(". "),
  );
}

const send = (method: "POST" | "PUT", path: string, body?: unknown) =>
  [
    path,
    {
      method,
      headers: { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    },
  ] as const;

export const researchApi = {
  listProviders: () => request<ResearchProvider[]>("/providers"),
  listRuns: () => request<ResearchRunSummary[]>("/research-runs"),
  listCompanyRuns: (slug: string) =>
    request<ResearchRunSummary[]>(`/companies/${slug}/research-runs`),
  start: (slug: string) =>
    request<ResearchRun>(...send("POST", `/companies/${slug}/research-runs`)),
  addCompany: (company: {
    name: string;
    website: string;
    ticker: string;
    location: string;
    vertical: string;
  }) => request<PursuedCompany>(...send("POST", "/companies", company)),
  pursueLead: (vertical: string, id: string) =>
    request<PursuedCompany>(
      ...send("POST", `/verticals/${vertical}/leads/${id}/pursue`),
    ),
  decideLead: (vertical: string, id: string, decision: LeadDecision | null) =>
    request<void>(
      ...send("PUT", `/verticals/${vertical}/leads/${id}/decision`, {
        decision,
      }),
    ),
  classifyLead: (
    vertical: string,
    id: string,
    classification: Classification | null,
  ) =>
    request<Lead>(
      ...send("PUT", `/verticals/${vertical}/leads/${id}/classification`, {
        classification,
      }),
    ),
  /** `path` is the company's address: a lead in a vertical, or a prospect. */
  checkOwnership: (path: string) =>
    request<Ownership>(...send("POST", `${path}/ownership-check`)),
  correctOwnership: (path: string, correction: OwnershipCorrection) =>
    request<Ownership>(...send("PUT", `${path}/ownership`, correction)),
  checkVertical: (vertical: string) =>
    request<{ queued: number }>(
      ...send("POST", `/verticals/${vertical}/ownership-checks`),
    ),
  setIdealSize: (vertical: string, smallest: number, largest: number) =>
    request<void>(
      ...send("PUT", `/verticals/${vertical}/ideal-size`, {
        idealMinEmployees: smallest,
        idealMaxEmployees: largest,
      }),
    ),
  setStage: (slug: string, stage: ProspectStage) =>
    request<PursuedCompany>(
      ...send("PUT", `/prospects/${slug}/stage`, { stage }),
    ),

  /** Follow a run until it finishes. Returns a function that stops following. */
  follow(
    runId: string,
    onRun: (run: ResearchRun) => void,
    onError: (message: string | null) => void,
  ) {
    const events = new EventSource(`/api/research-runs/${runId}/events`);
    events.onopen = () => onError(null);
    events.onmessage = (event: MessageEvent<string>) => {
      const run = JSON.parse(event.data) as ResearchRun;
      if (!isActive(run.status)) events.close();
      onRun(run);
    };
    events.onerror = () => {
      // The browser reconnects by itself unless the server refused the request.
      onError(
        events.readyState === EventSource.CLOSED
          ? UNAVAILABLE
          : "Connection lost. Reconnecting.",
      );
    };
    return () => events.close();
  },
};

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : UNAVAILABLE;
}
