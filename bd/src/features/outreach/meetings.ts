/** Finds meetings with companies we know in a calendar. Every other meeting is left alone. */
import type { Company, Contact, Pipeline } from "../../data/model.ts";
import { addressBook } from "./replies.ts";

export type Meeting = { id: string; at: string; emails: string[] };

/** The next meeting with each company that is not on record as having one, or as a client. */
export function findMeetings(
  meetings: readonly Meeting[],
  companies: readonly Company[],
  contacts: ReadonlyMap<string, Contact[]>,
  pipelines: Record<string, Pipeline>,
): { companyId: string; day: string }[] {
  const companyOf = addressBook(companies, contacts);
  const found = new Map<string, string>();
  for (const { at, emails } of meetings.toSorted((a, b) =>
    a.at.localeCompare(b.at),
  ))
    for (const email of emails) {
      const id = companyOf(email);
      const stage = id && pipelines[id]?.stage;
      if (!id || found.has(id) || stage === "meeting" || stage === "client")
        continue;
      found.set(id, at.slice(0, 10));
    }
  return [...found].map(([companyId, day]) => ({ companyId, day }));
}
