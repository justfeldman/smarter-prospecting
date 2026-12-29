/**
 * Whom to message on Instagram, and what to say. Instagram has no way for a program to write to somebody first, so
 * a person copies the message and sends it from their own account.
 */
import type {
  Company,
  FitSummary,
  InstagramAccount,
  InstagramReview,
  Pipeline,
  RecordSummary,
  Sender,
} from "../../data/model.ts";
import { SEGMENTS } from "../../lib/segments.ts";
import { isDue } from "../outreach/plan.ts";
import { ANY_QUESTION } from "../outreach/templates.ts";
import { accountOf, queueOf } from "./queue.ts";

/** Our own careful limit: Instagram blocks accounts that write to many strangers. */
export const MESSAGES_PER_DAY = 20;
/** One message and one reminder. */
export const MOST_MESSAGES = 2;

/** Opens the conversation itself. It works for business accounts. */
export const chatUrl = (account: string) => `https://ig.me/m/${account}`;

/** Reminders that are due first, then the good leads, then accounts nobody has looked at, best fit first. */
export function messageQueue(
  accounts: readonly InstagramAccount[],
  reviews: Record<string, InstagramReview>,
  fits: Record<string, FitSummary>,
  pipelines: Record<string, Pipeline>,
  summaries: Record<string, RecordSummary>,
  today: string,
): InstagramAccount[] {
  const known = new Map(accounts.map((item) => [item.companyId, item]));
  for (const [companyId, { account, country }] of Object.entries(reviews))
    known.set(companyId, { companyId, account, country });
  const all = [...known.values()].flatMap((item) => {
    const account = accountOf(item.account);
    return account ? [{ ...item, account }] : [];
  });
  const due = all.filter(({ companyId }) => {
    const pipeline = pipelines[companyId];
    return (
      pipeline?.stage === "contacted" &&
      pipeline.last === "dm" &&
      pipeline.tries < MOST_MESSAGES &&
      isDue(pipeline, today)
    );
  });
  const isNew = ({ companyId }: InstagramAccount) => {
    const pipeline = pipelines[companyId];
    return !pipeline || (pipeline.tries === 0 && !pipeline.last);
  };
  const good = all.filter(
    (item) =>
      reviews[item.companyId]?.verdict === "good" &&
      isNew(item) &&
      pipelines[item.companyId]?.stage !== "client" &&
      pipelines[item.companyId]?.stage !== "notFit",
  );
  const seen = new Set<string>();
  return [...due, ...good, ...queueOf(accounts, reviews, fits, pipelines)]
    .filter(({ companyId }) => !summaries[companyId]?.refusesEmail)
    .filter(({ account }) => !seen.has(account) && seen.add(account));
}

/** "Quillmont Med Spa Inc." as people say it. */
const spoken = (name: string) =>
  name
    .replace(/[\s,]+(inc|ltd|llc|corp|limited|pty\.? ltd|pty)\.?$/i, "")
    .trim();

const PLACES: Record<Company["segment"], string> = {
  store: "your store",
  medspa: "your clinic",
  fitness: "your studio",
  agency: "your agency",
  other: "you",
};

/** A short message about this business. It says only what we know. */
export function writeMessage(
  company: Pick<Company, "name" | "segment" | "city" | "country">,
  known: { adTag: boolean; hasFootage: boolean },
  sender: Sender | null,
  tries: number,
): string {
  const name = spoken(company.name);
  const from = sender && `${sender.name.split(" ")[0]} from ${sender.business}`;
  if (tries > 0)
    return [
      `Hi ${name} team, ${from ? `${from} again` : "one more note from me"}.`,
      "Would it help to see a couple of your own clips turned into ads before you decide anything? If this is not for you, just say so and I will leave you be.",
    ].join(" ");
  const place = PLACES[company.segment];
  const lines = [
    `Hi ${name} team!${from ? ` I’m ${from}.` : ""} ${
      known.hasFootage
        ? "I had a look at your page, and there is good footage there to work with."
        : `I came across ${place}${company.city ? ` in ${company.city}` : ""}.`
    }${known.adTag ? " Your website is set up for online ads, so new videos may already be on your list." : ""}`,
    "We turn footage you already have into short video ads, test them, and learn which ones people respond to.",
    SEGMENTS[company.segment].opener ?? ANY_QUESTION,
    `Happy to show you with a few of your own clips.${
      company.country === "AU"
        ? " My co-founder is moving to Australia, so you would have someone here."
        : ""
    } Not for you? Just say so and I won’t message again.`,
  ];
  return lines.join("\n\n");
}
