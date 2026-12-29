/**
 * Which Instagram accounts to look at next. Instagram does not let programs read it, so a person looks and writes
 * down what they see. The accounts come from the companies' own websites.
 */
import type {
  Company,
  FitSummary,
  InstagramAccount,
  InstagramReview,
  Pipeline,
} from "../../data/model.ts";
import { siteOf } from "../../lib/sites.ts";

export const PICKS = "Instagram picks";

export const VERDICTS = {
  good: "Good lead",
  maybe: "Maybe",
  no: "Not for us",
} as const;
export const LAST_POSTS = {
  week: "This week",
  month: "This month",
  older: "Longer ago",
  none: "No posts",
} as const;

/** What website builders leave behind when nobody fills in the link. */
const LEFTOVERS =
  /^(wix|wixstudio|shopify|squarespace|wordpress|godaddy|weebly|instagram|https?|www|o1|en_us|username|yourusername|youraccount)$/;
const NOT_ACCOUNTS =
  /^(p|reels?|explore|stories|embed|static|accounts|tv|direct)$/;

/** "@name", "name" or a link, as the bare name. Null when it is none of these. */
export function accountOf(text: string): string | null {
  const name = text
    .trim()
    .replace(/^(https?:\/\/)?(www\.|m\.)?instagram\.com\//i, "")
    .replace(/^@/, "")
    .replace(/[/?#].*$/, "")
    .replace(/\.+$/, "")
    .toLowerCase();
  return /^[a-z0-9_.]{2,30}$/.test(name) &&
    !LEFTOVERS.test(name) &&
    !NOT_ACCOUNTS.test(name)
    ? name
    : null;
}

export const accountUrl = (account: string) =>
  `https://www.instagram.com/${account}/`;

/** Once we are in touch, or have ruled them out, there is nothing left to decide. */
const DECIDED = new Set([
  "contacted",
  "replied",
  "meeting",
  "client",
  "notFit",
]);

/** Accounts somebody asked for come first, then the best fit. Shops of one chain share an account. */
export function queueOf(
  accounts: readonly InstagramAccount[],
  reviews: Record<string, InstagramReview>,
  fits: Record<string, FitSummary>,
  pipelines: Record<string, Pipeline>,
): InstagramAccount[] {
  const known = new Set(accounts.map(({ companyId }) => companyId));
  const asked = Object.entries(reviews).flatMap(([companyId, review]) =>
    known.has(companyId)
      ? []
      : [{ companyId, account: review.account, country: review.country }],
  );
  const waiting = (id: string) => !!reviews[id] && !reviews[id].verdict;
  const seen = new Set(
    Object.values(reviews).flatMap(({ verdict, account }) =>
      verdict ? [account] : [],
    ),
  );
  return [...accounts, ...asked]
    .flatMap((item) => {
      const account = accountOf(
        reviews[item.companyId]?.account ?? item.account,
      );
      return account ? [{ ...item, account }] : [];
    })
    .filter(
      ({ companyId }) =>
        waiting(companyId) ||
        (!reviews[companyId] &&
          !DECIDED.has(pipelines[companyId]?.stage ?? "")),
    )
    .toSorted(
      (a, b) =>
        Number(waiting(b.companyId)) - Number(waiting(a.companyId)) ||
        (fits[b.companyId]?.score ?? -1) - (fits[a.companyId]?.score ?? -1) ||
        a.companyId.localeCompare(b.companyId),
    )
    .filter(({ account, companyId }) =>
      seen.has(account) && !waiting(companyId) ? false : seen.add(account),
    );
}

const compact = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, "");
const SHORTEST = 5;

/** Businesses whose web address or name begins the account's name, such as sample.example for "sampleau". */
export function guessCompanies(
  account: string,
  companies: readonly Company[],
): Company[] {
  const name = compact(account);
  return companies
    .filter(({ name: company, website }) =>
      [compact(company), compact(siteOf(website)?.split(".")[0] ?? "")].some(
        (own) => own.length >= SHORTEST && name.startsWith(own),
      ),
    )
    .slice(0, 5);
}

/** What the answers may mean. This is our reading, and the page says so. */
export function readingOf(
  { followers, lastPost }: Pick<InstagramReview, "followers" | "lastPost">,
  adTag: boolean,
): string | null {
  const small = followers !== null && followers < 1000;
  if (adTag && small)
    return "Set up for ads with a small following. New ads could matter more to them than posts.";
  if (adTag && (lastPost === "older" || lastPost === "none"))
    return "Set up for ads, but the account is quiet. They may lack time or content.";
  if (followers !== null && followers >= 10_000 && lastPost === "week")
    return "Busy account with an audience. There should be plenty of footage to reuse.";
  if (!adTag && small && lastPost === "none")
    return "No sign of marketing yet. They may be too early for us.";
  return null;
}
