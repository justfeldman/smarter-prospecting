/** The 1,000 we write to first, who that is at each company, and what goes out today. */
import type {
  Company,
  Contact,
  Pipeline,
  RecordSummary,
  Sender,
} from "../../data/model.ts";
import { canDecide } from "../../data/seniority.ts";
import type { Country } from "../../lib/countries.ts";
import { CHAIN } from "../../lib/segments.ts";
import type { Fits } from "../map/filters.ts";
import { isDue, MAX_TRIES } from "./plan.ts";
import { type Draft, type Reason, TEMPLATES, writeDraft } from "./templates.ts";

export const CAMPAIGN = "First 1,000";
/** Companies that the engine finds later join the campaign through this list. */
export const AI_PICKS = "AI picks";
/** More for Australia, where the product is sold in person first. */
export const MIX: Record<Country, number> = {
  AU: 600,
  CA: 400,
  US: 0,
};
/** A new sender that sends more than this looks like spam to mail providers. */
export const EMAILS_PER_DAY = 50;

/** Desks that answer customers or suppliers. Nobody there decides about ads. */
const WRONG_DESK =
  /^(no-?reply|do-?not-?reply|support|help|customer|client|service|onlineservice|orders?|returns?|careers?|jobs|hr|recruit|privacy|legal|accounts?|billing|invoice|press|web|webmaster|booking|reception|wholesale|warehouse|shipping|repairs?|example|test|your|user|name)/i;

/** What a page called a name, but is a button or a job. */
const NOT_A_NAME =
  /^i[’'`]m\b|\b(present day|therapist|injector|nurse|gift|cards?|about|hello|welcome|np|team|manager|google|tag|book|appointment|partner|site|clinic|studio|store|shop|director|founder|owner|coach|our|the|jane doe|john doe|john smith|favourites|registration|contact|meet|read|more|marketing|media|agency|sales|summer|head)\b/i;

export const isName = (name: string) =>
  /^\p{Lu}[\p{Ll}'’-]+(?:-\p{Lu}\p{Ll}+)?(?: \p{Lu}[\p{L}'’.-]*){1,2}$/u.test(
    name,
  ) && !NOT_A_NAME.test(name);

const label = (host: string) =>
  host
    .toLowerCase()
    .replace(/^www\./, "")
    .split(".")[0]
    .replace(/-/g, "");

/** Whether an address is plainly this company's own, going by its website. */
function isOwn(email: string, website: string | null): boolean {
  if (!website) return false;
  let host: string;
  try {
    host = new URL(website).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return false;
  }
  const domain = email.split("@")[1].toLowerCase();
  if (host === domain || host.endsWith(`.${domain}`)) return true;
  const [a, b] = [label(host), label(domain)];
  return Math.min(a.length, b.length) > 4 && (a.includes(b) || b.includes(a));
}

export type Recipient = {
  email: string;
  /** Who we greet, when a decision-maker is named on their website. */
  person: Contact | null;
};

export function recipientOf(
  company: Company,
  contacts: readonly Contact[],
): Recipient | null {
  if (contacts.some(({ doNotEmail }) => doNotEmail)) return null;
  const deciders = contacts.filter(
    ({ name, title, isEdited }) =>
      isEdited || (canDecide(title) && isName(name)),
  );
  const direct = deciders.find(({ email }) => email);
  if (direct) return { email: direct.email!, person: direct };
  const { email, website } = company;
  return email && !WRONG_DESK.test(email) && isOwn(email, website)
    ? { email, person: deciders[0] ?? null }
    : null;
}

export function byCompany(contacts: readonly Contact[]) {
  const result = new Map<string, Contact[]>();
  for (const contact of contacts)
    result.set(contact.companyId, [
      ...(result.get(contact.companyId) ?? []),
      contact,
    ]);
  return result;
}

const nameless: Contact[] = [];

/**
 * The best companies to write to: a strong fit, an address of their own, no refusal, not a chain and
 * not contacted yet. Agencies are left out because they need another pitch. A named decision-maker
 * comes first, then the score.
 */
export function pickAudience(
  companies: readonly Company[],
  fits: Fits,
  contacts: ReadonlyMap<string, Contact[]>,
  summaries: Record<string, RecordSummary>,
  pipelines: Record<string, Pipeline>,
  count: number,
): Company[] {
  const taken = new Set<string>();
  return companies
    .filter(
      ({ id, segment, locations }) =>
        fits[id]?.priority === "high" &&
        segment !== "agency" &&
        segment !== "other" &&
        locations < CHAIN &&
        !summaries[id]?.refusesEmail &&
        !pipelines[id],
    )
    .flatMap((company) => {
      const to = recipientOf(company, contacts.get(company.id) ?? nameless);
      return to ? [{ company, to }] : [];
    })
    .toSorted(
      (a, b) =>
        Number(!!b.to.person) - Number(!!a.to.person) ||
        fits[b.company.id].score! - fits[a.company.id].score! ||
        a.company.name.localeCompare(b.company.name),
    )
    .filter(({ to }) => {
      const email = to.email.toLowerCase();
      return !taken.has(email) && taken.add(email);
    })
    .slice(0, count)
    .map(({ company }) => company);
}

/** Whether another email may go to them now: the first one, or a follow-up that is due. */
function isNext(pipeline: Pipeline | undefined, today: string): boolean {
  if (!pipeline || pipeline.tries === 0)
    return !["replied", "meeting", "client", "notFit"].includes(
      pipeline?.stage ?? "",
    );
  return (
    pipeline.stage === "contacted" &&
    // Whom we wrote to on Instagram or LinkedIn gets the reminder there.
    pipeline.last !== "dm" &&
    pipeline.last !== "linkedin" &&
    pipeline.tries < MAX_TRIES &&
    isDue(pipeline, today)
  );
}

export type BatchItem = {
  companyId: string;
  company: string;
  city: string | null;
  country: Country;
  person: string | null;
  email: string;
  /** Tries before this one, which is also the template. */
  tries: number;
  /** Why we may write, unless it is their job at a published address. */
  reason?: Reason;
  /** What it is about, instead of the number of the template. */
  label?: string;
  draft: Draft;
};

/** What can go out today: follow-ups first, then new companies in the order of the list. */
export function batchFor(
  companies: readonly Company[],
  contacts: ReadonlyMap<string, Contact[]>,
  summaries: Record<string, RecordSummary>,
  pipelines: Record<string, Pipeline>,
  sender: Sender,
  today: string,
  count: number,
): BatchItem[] {
  return companies
    .flatMap((company) => {
      const { id, name, city, country } = company;
      const pipeline = pipelines[id];
      if (!isNext(pipeline, today) || summaries[id]?.refusesEmail) return [];
      const to = recipientOf(company, contacts.get(id) ?? nameless);
      if (!to) return [];
      const tries = pipeline?.tries ?? 0;
      return [
        {
          companyId: id,
          company: name,
          city,
          country,
          person: to.person?.name ?? null,
          email: to.email,
          tries,
          draft: writeDraft(TEMPLATES[tries], company, to.person, sender),
        },
      ];
    })
    .toSorted((a, b) => Number(b.tries > 0) - Number(a.tries > 0))
    .slice(0, count);
}
