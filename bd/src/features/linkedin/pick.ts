/** Whom to write to next on LinkedIn, and what came of it. */
import type {
  Company,
  Contact,
  FitSummary,
  LinkedInMessage,
  Pipeline,
  RecordSummary,
  Touch,
} from "../../data/model.ts";
import { canDecide, seniority } from "../../data/seniority.ts";
import { CHAIN } from "../../lib/segments.ts";
import { isName } from "../outreach/campaign.ts";

/** Whom to write to at a company: who runs it, then who runs the marketing, then anybody added by hand. */
export const personAt = (contacts: readonly Contact[]): Contact | undefined =>
  contacts
    .filter(
      ({ name, title, isEdited }) =>
        isEdited || (canDecide(title) && isName(name)),
    )
    .toSorted((a, b) => seniority(a.title) - seniority(b.title))[0];

/** Companies nobody is in touch with, where we know a decision-maker: who runs it first, then the best fit. */
export function nextPeople(
  companies: readonly Company[],
  contacts: ReadonlyMap<string, Contact[]>,
  fits: Record<string, FitSummary>,
  pipelines: Record<string, Pipeline>,
  summaries: Record<string, RecordSummary>,
  messages: Record<string, LinkedInMessage>,
  count: number,
): { company: Company; person: Contact }[] {
  const taken = new Set(
    Object.values(messages).map(({ person }) => person.toLowerCase()),
  );
  const isOpen = ({ stage, last }: Pipeline) =>
    !last &&
    !["contacted", "replied", "meeting", "client", "notFit"].includes(stage);
  return companies
    .filter(
      ({ id, segment, locations }) =>
        // Agencies need another pitch, and chains seldom buy from somebody new.
        segment !== "agency" &&
        locations < CHAIN &&
        fits[id]?.priority &&
        fits[id].priority !== "low" &&
        !messages[id] &&
        !summaries[id]?.refusesEmail &&
        (!pipelines[id] || isOpen(pipelines[id])),
    )
    .flatMap((company) => {
      const person = personAt(contacts.get(company.id) ?? []);
      return person ? [{ company, person }] : [];
    })
    .toSorted(
      (a, b) =>
        seniority(a.person.title) - seniority(b.person.title) ||
        fits[b.company.id].score! - fits[a.company.id].score! ||
        a.company.name.localeCompare(b.company.name),
    )
    .filter(({ person }) => {
      const name = person.name.toLowerCase();
      return !taken.has(name) && taken.add(name);
    })
    .slice(0, count);
}

export type Results = {
  sent: number;
  accepted: number;
  replied: number;
  meetings: number;
};

/** What came of the invitations. An answer counts when it came after our first message. */
export function resultsOf(
  messages: Record<string, LinkedInMessage>,
  touches: readonly Touch[],
): Results {
  const all = Object.values(messages);
  const written = new Set<string>();
  const after = {
    talk: new Set<string>(),
    reply: new Set<string>(),
    meeting: new Set<string>(),
  };
  for (const { companyId, kind } of touches)
    if (kind === "linkedin") written.add(companyId);
    else if (
      (kind === "talk" || kind === "reply" || kind === "meeting") &&
      written.has(companyId)
    )
      after[kind].add(companyId);
  return {
    sent: written.size,
    accepted: all.filter(({ acceptedAt }) => acceptedAt).length,
    replied: after.reply.union(after.talk).size,
    meetings: after.meeting.size,
  };
}
