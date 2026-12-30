/**
 * One page about our outreach, laid out like a newspaper. Every line is counted or copied from the log. Nothing is
 * written by a model, so nothing in it can be made up.
 */
import { isTry } from "../outreach/plan.ts";
import type { OutreachKind, Pipeline } from "../../data/model.ts";
import type { NewsItem } from "./suggest.ts";

export type OutreachEvent = {
  companyId: string;
  company: string;
  city: string | null;
  at: string;
  kind: OutreachKind | "client" | "no";
  text: string;
  /** Who on the team logged it. */
  by?: string | null;
};

export const PERIODS = {
  day: { label: "Today", days: 1, before: "Yesterday" },
  week: { label: "Last 7 days", days: 7, before: "7 days before" },
  month: { label: "Last 30 days", days: 30, before: "30 days before" },
} as const;
export type Period = keyof typeof PERIODS;

export const COUNTS = {
  contacted: "Businesses contacted",
  emails: "Emails",
  calls: "Calls",
  visits: "Visits",
  messages: "Direct messages",
  talks: "Conversations",
  replies: "Replies",
  meetings: "Meetings",
  clients: "New clients",
} as const;
type Counts = Record<keyof typeof COUNTS, number>;

type Place = { companyId: string; company: string };
export type Story = Place & {
  kind: "client" | "meeting" | "talk" | "reply" | "no";
  headline: string;
  city: string | null;
  sentences: string[];
};
export type Edition = {
  from: string;
  to: string;
  counts: Counts;
  before: Counts;
  headline: string;
  /** Null when no company did anything, so the headline is about the numbers. */
  lead: Story | null;
  stories: Story[];
  /** Stories that did not fit on the page. */
  more: number;
  waiting: Place[];
  next: (Place & { day: string })[];
  news: NewsItem[];
};

// What fits on one sheet of paper.
const STORIES = 6;
const NEWS = 4;
const QUOTE = 140;

/** The day where the app runs, such as 2027-01-08. */
const dayOf = (at: string) => new Date(at).toLocaleDateString("en-CA");
const shift = (day: string, days: number) => {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};
export const dayName = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-CA", {
    timeZone: "UTC",
    month: "long",
    day: "numeric",
  });
const some = (count: number, one: string, many: string) =>
  `${count.toLocaleString("en-CA")} ${count === 1 ? one : many}`;
const quote = (text: string) =>
  text
    ? ` The log says: “${text.length > QUOTE ? `${text.slice(0, QUOTE).trimEnd()}…` : text}”.`
    : "";

const RANK = ["client", "meeting", "reply", "talk", "no"] as const;
const HEADLINES: Record<Story["kind"], (company: string) => string> = {
  client: (company) => `${company} is now a client`,
  meeting: (company) => `${company} agrees to meet`,
  talk: (company) => `${company} talks with us`,
  reply: (company) => `${company} writes back`,
  no: (company) => `${company} is not a fit`,
};

function count(events: readonly OutreachEvent[]): Counts {
  const of = (...kinds: OutreachEvent["kind"][]) =>
    events.filter(({ kind }) => kinds.includes(kind));
  const companies = (list: OutreachEvent[]) =>
    new Set(list.map(({ companyId }) => companyId)).size;
  return {
    contacted: companies(
      of("email", "call", "visit", "dm", "linkedin", "talk"),
    ),
    emails: of("email").length,
    calls: of("call").length,
    visits: of("visit").length,
    messages: of("dm", "linkedin").length,
    talks: of("talk").length,
    replies: of("reply").length,
    meetings: of("meeting").length,
    clients: companies(of("client")),
  };
}

/** What happened with one company, from our first try until now. */
function tell(
  kind: Story["kind"],
  history: readonly OutreachEvent[],
  pipeline: Pipeline | undefined,
): Story {
  const { companyId, company, city } = history[0];
  const last = (wanted: OutreachEvent["kind"]) =>
    history.findLast((event) => event.kind === wanted);
  const tries = history.filter(({ kind }) => isTry(kind));
  const sentences: string[] = [];
  if (tries.length) {
    const emails = tries.filter((e) => e.kind === "email").length;
    const calls = tries.filter((e) => e.kind === "call").length;
    const visits = tries.filter((e) => e.kind === "visit").length;
    const messages = tries.length - emails - calls - visits;
    const how = [
      emails && `sent ${some(emails, "email", "emails")}`,
      calls && `made ${some(calls, "call", "calls")}`,
      visits && `paid ${some(visits, "visit", "visits")}`,
      messages && `sent ${some(messages, "direct message", "direct messages")}`,
    ]
      .filter(Boolean)
      .join(" and ");
    const days = [dayOf(tries[0].at), dayOf(tries.at(-1)!.at)];
    sentences.push(
      days[0] === days[1]
        ? `We ${how} on ${dayName(days[0])}.`
        : `We ${how} between ${dayName(days[0])} and ${dayName(days[1])}.`,
    );
  }
  const reply = last("reply");
  if (reply)
    sentences.push(
      `They replied on ${dayName(dayOf(reply.at))}.${quote(reply.text)}`,
    );
  const talk = last("talk");
  if (talk)
    sentences.push(
      `We talked with them on ${dayName(dayOf(talk.at))}.${quote(talk.text)}`,
    );
  const meeting = last("meeting");
  if (meeting && kind !== "no")
    sentences.push(
      `A meeting was logged on ${dayName(dayOf(meeting.at))}.${quote(meeting.text)}`,
    );
  if (kind === "client")
    sentences.push(
      `They became a client on ${dayName(dayOf(last("client")!.at))}.`,
    );
  if (kind === "no")
    sentences.push("They are marked as not a fit, so we leave them alone.");
  else if (pipeline?.followUp)
    sentences.push(`Our next step is on ${dayName(pipeline.followUp)}.`);
  return {
    companyId,
    company,
    city,
    kind,
    headline: HEADLINES[kind](company),
    sentences,
  };
}

const headlineFor = (counts: Counts, period: Period): string =>
  counts.contacted
    ? `${some(counts.contacted, "business", "businesses")} contacted, no answers yet`
    : period === "day"
      ? "Nothing went out today"
      : `Nothing went out in the last ${PERIODS[period].days} days`;

/** `events` is the whole log, oldest first, because a story starts at the first try. */
export function makeEdition(
  events: readonly OutreachEvent[],
  pipelines: Record<string, Pipeline>,
  articles: readonly NewsItem[],
  period: Period,
  today: string,
): Edition {
  const { days } = PERIODS[period];
  const from = shift(today, 1 - days);
  // A status that was taken back is not news.
  const standing = events.filter(({ kind, companyId }) => {
    const stage = pipelines[companyId]?.stage;
    return kind === "client"
      ? stage === "client"
      : kind !== "no" || stage === "notFit";
  });
  const within = (start: string, end: string) =>
    standing.filter(({ at }) => dayOf(at) >= start && dayOf(at) <= end);
  const now = within(from, today);
  const histories = Map.groupBy(standing, ({ companyId }) => companyId);
  const isContacted = (id: string) =>
    !!histories.get(id)?.some(({ kind }) => kind !== "client" && kind !== "no");

  const stories = [...Map.groupBy(now, ({ companyId }) => companyId)]
    .flatMap(([id, recent]) => {
      // The end of the story is the news: a no after an answer is a no.
      const kind =
        pipelines[id]?.stage === "notFit"
          ? recent.some((e) => e.kind === "no") && isContacted(id)
            ? "no"
            : undefined
          : RANK.find((rank) => recent.some((e) => e.kind === rank));
      return kind
        ? [
            {
              story: tell(kind, histories.get(id)!, pipelines[id]),
              at: recent.at(-1)!.at,
            },
          ]
        : [];
    })
    .toSorted(
      (a, b) =>
        RANK.indexOf(a.story.kind) - RANK.indexOf(b.story.kind) ||
        b.at.localeCompare(a.at),
    )
    .map(({ story }) => story);
  // A no is worth a line, not the front of the page.
  const lead = stories[0] && stories[0].kind !== "no" ? stories[0] : null;
  const rest = lead ? stories.slice(1) : stories;
  const counts = count(now);

  const names = new Map(events.map((event) => [event.companyId, event]));
  const place = (id: string): Place => ({
    companyId: id,
    company: names.get(id)!.company,
  });
  const recent = new Set(now.map(({ companyId }) => companyId));
  return {
    from,
    to: today,
    counts,
    before: count(within(shift(from, -days), shift(from, -1))),
    headline: lead
      ? lead.headline
      : counts.replies
        ? `${some(counts.replies, "reply", "replies")} in, none a yes`
        : headlineFor(counts, period),
    lead,
    stories: rest.slice(0, STORIES),
    more: Math.max(0, rest.length - STORIES),
    waiting: [...recent]
      .filter((id) => pipelines[id]?.stage === "contacted")
      .map(place),
    next: Object.entries(pipelines)
      .filter(
        ([id, { stage, followUp }]) =>
          followUp &&
          stage !== "notFit" &&
          followUp <= shift(today, 7) &&
          isContacted(id),
      )
      .map(([id, { followUp }]) => ({ ...place(id), day: followUp! }))
      .toSorted((a, b) => a.day.localeCompare(b.day)),
    news: articles
      .filter(({ companyId, publishedOn, seenOn }) => {
        const day = publishedOn ?? seenOn;
        return isContacted(companyId) && day >= from && day <= today;
      })
      .slice(0, NEWS),
  };
}
