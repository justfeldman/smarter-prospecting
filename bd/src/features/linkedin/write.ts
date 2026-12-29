/**
 * What to say to one person on LinkedIn, and why. LinkedIn does not allow programs to read it or to send for somebody,
 * so a person approves the words, copies them and sends them. The words are put together by fixed rules.
 */
import type {
  Company,
  CompanyRecord,
  LinkedInMessage,
  LinkedInStatus,
  Quote,
  Sender,
} from "../../data/model.ts";
import { SEGMENTS } from "../../lib/segments.ts";
import type { NewsItem } from "../news/suggest.ts";
import type { Topic } from "../news/topics.ts";
import { ANY_QUESTION } from "../outreach/templates.ts";

/** What an invitation can hold on every account, and on some paid ones. */
export const SHORT = 200;
export const LONGEST = 300;

export const LINKEDIN_STATUS: Record<LinkedInStatus, string> = {
  draft: "waits for approval",
  approved: "ready to send",
  sent: "invitation sent",
  accepted: "accepted, message ready",
  done: "message sent",
};

/** News of these kinds is a reason to say hello. */
const GOOD: ReadonlySet<Topic> = new Set([
  "opening",
  "launch",
  "money",
  "people",
  "award",
]);
/** After this many days it is no longer news. */
const FRESH = 60;
const LONG_TITLE = 60;

export type Angle = {
  /** For the person who approves: what was found, and where. */
  found: Quote;
  /** The sentence it becomes, or null when it is only background. */
  hook: string | null;
};

const isFresh = (date: string | null, today: string) => {
  const age = (Date.parse(today) - Date.parse(date ?? "")) / 86_400_000;
  return age >= 0 && age <= FRESH;
};

/** The best reason to write that we can point to: recent news, or else what they say about themselves. */
export function angleOf(
  record: Pick<CompanyRecord, "company" | "research">,
  articles: readonly NewsItem[],
  today: string,
): Angle | null {
  const { company, research } = record;
  const article = articles.find(
    ({ companyId, topic, publishedOn, seenOn }) =>
      companyId === company.id &&
      GOOD.has(topic) &&
      isFresh(publishedOn ?? seenOn, today),
  );
  if (article)
    return {
      found: {
        text: `“${article.title}” (${article.publisher}, ${article.publishedOn ?? `seen ${article.seenOn}`})`,
        url: article.url,
      },
      hook:
        article.title.length <= LONG_TITLE
          ? `I read “${article.title}”.`
          : `I read about ${spoken(company.name)} in ${article.publisher}.`,
    };
  if (research?.status !== "done") return null;
  const { news, about } = research.findings;
  const own = news
    .filter(({ date }) => isFresh(date, today))
    .toSorted((a, b) => b.date.localeCompare(a.date))[0];
  if (own)
    return {
      found: {
        text: `“${own.title}” (their website, ${own.date})`,
        url: own.url,
      },
      hook:
        own.title.length <= LONG_TITLE
          ? `I saw “${own.title}” on your website.`
          : `I saw the latest news on your website.`,
    };
  return about && { found: about, hook: null };
}

/** "Quillmont Med Spa Inc." as people say it. */
export const spoken = (name: string) =>
  name
    .replace(/[\s,]+(inc|ltd|llc|corp|limited|pty\.? ltd|pty)\.?$/i, "")
    .trim();

const WHOM: Record<Company["segment"], string> = {
  store: "brands",
  medspa: "clinics",
  fitness: "gyms and studios",
  agency: "agencies",
  other: "businesses",
};
const firstName = (name: string) => name.split(" ")[0];

/** The note with an invitation. It fits every account, and says only what we know. */
export function writeInvitation(
  person: string,
  company: Pick<Company, "name" | "segment" | "city">,
  hook: string | null,
): string {
  const name = spoken(company.name);
  const hello = `Hi ${firstName(person)}, `;
  const close = "Would be great to connect.";
  const work = `I help ${WHOM[company.segment]} turn footage they already have into video ads.`;
  const tries = [
    ...(hook
      ? [`${hello}${hook} ${work} ${close}`, `${hello}${hook} ${close}`]
      : []),
    ...(company.city && !name.includes(company.city)
      ? [`${hello}I came across ${name} in ${company.city}. ${work} ${close}`]
      : []),
    `${hello}I came across ${name}. ${work} ${close}`,
  ];
  return (
    tries.find(({ length }) => length <= SHORT) ?? `${hello}${work} ${close}`
  );
}

/** The first real message, once they have accepted. */
export function writeAfter(
  person: string,
  company: Pick<Company, "segment" | "country">,
  sender: Sender | null,
): string {
  return [
    `Thanks for connecting, ${firstName(person)}.`,
    SEGMENTS[company.segment].opener ?? ANY_QUESTION,
    `I ask because ${sender ? `at ${sender.business} ` : ""}we turn footage a business already has into short video ads, test them, and learn which ones people respond to.${
      company.country === "AU"
        ? " My co-founder is moving to Australia, so you would have someone here."
        : ""
    }`,
    "Would 15 minutes be useful? If it is not for you, just say so.",
  ].join("\n\n");
}

/** A link to somebody's own page, tidied up. Null when it is something else. */
export function profileOf(link: string): string | null {
  const name =
    /^(?:https?:\/\/)?(?:[a-z]{2,3}\.)?linkedin\.com\/in\/([^/?#\s]{2,100})/i.exec(
      link.trim(),
    )?.[1];
  return name ? `https://www.linkedin.com/in/${name}/` : null;
}

/** Their page, or a search for them that a person looks through. */
export const personUrl = (
  { person, profileUrl }: Pick<LinkedInMessage, "person" | "profileUrl">,
  company: string,
) =>
  profileUrl ??
  `https://www.linkedin.com/search/results/people/?${new URLSearchParams({
    keywords: `${person} ${spoken(company)}`,
  })}`;
