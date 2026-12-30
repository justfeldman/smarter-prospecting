/** Which emails a day's news is worth, and why the rest are not. A person reads and sends them. */
import type {
  Company,
  Contact,
  Pipeline,
  RecordSummary,
  Sender,
  Touch,
} from "../../data/model.ts";
import { type BatchItem, recipientOf } from "../outreach/campaign.ts";
import { isDue, MAX_TRIES } from "../outreach/plan.ts";
import { type Draft, SIGN_OFF, writeDraft } from "../outreach/templates.ts";
import type { Topic } from "./topics.ts";

export type NewsItem = {
  id: string;
  companyId: string;
  company: string;
  url: string;
  title: string;
  publisher: string;
  excerpt: string;
  publishedOn: string | null;
  seenOn: string;
  topic: Topic;
  matchedBy: string;
};

/** News that is a reason to write. */
export const GOOD_NEWS: ReadonlySet<Topic> = new Set([
  "opening",
  "launch",
  "money",
  "people",
  "award",
]);
/** After this many days it is no longer news to them. */
const FRESH = 21;

const FIRST = {
  subject: "{company} in the news, and a question about video ads",
  body: `Hi {greeting},

I read this about {company}: “{headline}” ({publisher}).

{question}

I ask because we have an engine that turns footage a business already has into short video ads, tests which ones people respond to, and learns from every round. News like yours is a good moment to try it, with clips you already have.

Would 15 minutes next week be useful?{local}

${SIGN_OFF}`,
};
const KNOWN = {
  subject: "I saw your news: {company}",
  body: `Hi {greeting},

I read this about {company}: “{headline}” ({publisher}).

Is there footage from it that we could turn into ads while people are talking about it? If so, tell me what you have and I will suggest where to start.

${SIGN_OFF}`,
};

function newsDraft(
  known: boolean,
  item: NewsItem,
  company: Company,
  person: Contact | null,
  sender: Sender | null,
): Draft {
  const { subject, body } = writeDraft(
    { name: "", use: "", ...(known ? KNOWN : FIRST) },
    company,
    person,
    sender,
  );
  return {
    subject,
    // Last, so that braces in a headline are left alone.
    body: body
      .replace("{publisher}", () => item.publisher)
      .replace("{headline}", () => item.title),
  };
}

export type Suggestion = { email: BatchItem } | { reason: string };

export function suggest(
  item: NewsItem,
  company: Company,
  contacts: readonly Contact[],
  summary: RecordSummary | undefined,
  pipeline: Pipeline | undefined,
  lastEmail: string | null,
  sender: Sender | null,
  today: string,
): Suggestion {
  const stage = pipeline?.stage;
  const age =
    (Date.parse(today) - Date.parse(item.publishedOn ?? item.seenOn)) /
    86_400_000;
  if (stage === "notFit") return { reason: "They are marked as not a fit." };
  if (summary?.refusesEmail || contacts.some(({ doNotEmail }) => doNotEmail))
    return { reason: "They refuse marketing email." };
  if (item.topic === "trouble")
    return { reason: "Bad news. This is not the moment to sell." };
  if (item.topic === "mention")
    return {
      reason: "The article only mentions them, so it is not their news.",
    };
  if (!GOOD_NEWS.has(item.topic))
    return { reason: "Nothing in it gives a reason to write." };
  if (age > FRESH) return { reason: "Too old to write about." };
  if (lastEmail && lastEmail.slice(0, 10) >= item.seenOn)
    return { reason: "You wrote to them since." };
  const known = ["replied", "meeting", "client"].includes(stage ?? "");
  if (stage === "contacted") {
    if (pipeline!.tries >= MAX_TRIES)
      return { reason: "Four tries without an answer. Leave them alone." };
    if (!isDue(pipeline, today))
      return {
        reason:
          `Already contacted. ${pipeline!.followUp ? `Next try on ${pipeline!.followUp}.` : ""}`.trim(),
      };
  }
  const to = recipientOf(company, contacts);
  if (!to)
    return {
      reason: "No business address that we may use. Call them instead.",
    };
  return {
    email: {
      companyId: company.id,
      company: company.name,
      city: company.city,
      country: company.country,
      person: to.person?.name ?? null,
      email: to.email,
      tries: pipeline?.tries ?? 0,
      reason: known ? "known" : "role",
      label: item.title,
      draft: newsDraft(known, item, company, to.person, sender),
    },
  };
}

/** The last email to each company. */
export function lastEmails(touches: readonly Touch[]): Map<string, string> {
  return new Map(
    touches
      .filter(({ kind }) => kind === "email")
      .map(({ companyId, at }) => [companyId, at]),
  );
}
