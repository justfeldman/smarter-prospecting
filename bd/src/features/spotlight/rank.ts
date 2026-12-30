/**
 * Which business is the most interesting to look at now, and why. Every point has a reason the user can read.
 * Change the weights here and nowhere else.
 */
import type {
  Company,
  Contact,
  FitSummary,
  Pipeline,
} from "../../data/model.ts";
import { seniority } from "../../data/seniority.ts";
import { CHAIN } from "../../lib/segments.ts";
import { type Trend, traitsOf } from "../learning/learn.ts";
import { GOOD_NEWS, type NewsItem } from "../news/suggest.ts";

/** What the user can ask for. Several together must all be true. */
export const NEEDS = {
  ads: "Ad tags seen",
  footage: "Has footage",
  owner: "Owner known",
  growing: "Several locations",
  news: "In the news",
  reach: "Phone and email",
} as const;
export type Need = keyof typeof NEEDS;
export const NEED_KEYS = Object.keys(NEEDS) as Need[];

export type Part = {
  label: string;
  points: number;
  max: number;
  reason: string;
  /** The article, when there is one. */
  url?: string;
};
export type Spot = {
  company: Company;
  person: Contact | null;
  score: number;
  parts: Part[];
  /** Which wishes they answer. */
  has: Need[];
};

/** Together 100. */
const MAX = { fit: 45, moment: 20, person: 15, learned: 10, size: 5, reach: 5 };
/** After this many days it is no longer news to them, and trouble has passed. */
const FRESH = 21;
const TROUBLE = 90;
/** Of one kind in one town, so that ten med spas of one street do not fill the list. */
const ALIKE = 2;

/** What our own outreach says about companies like this one. Only differences that are not luck count. */
function lessonFor(company: Company, trends: readonly Trend[]): Part {
  const traits: Record<string, string> = traitsOf(company);
  const of = (wanted: Trend["verdict"]) =>
    trends
      .filter(
        ({ trait, value, verdict }) =>
          traits[trait] === value && verdict === wanted,
      )
      .map(({ value }) => value);
  const [better, worse] = [of("better"), of("worse")];
  const middle = MAX.learned / 2;
  const points = middle + middle * (better.length - worse.length);
  return {
    label: "Learned from our outreach",
    max: MAX.learned,
    points: Math.min(MAX.learned, Math.max(0, points)),
    reason:
      [
        better.length && `These answer more often: ${better.join("; ")}.`,
        worse.length && `These answer less often: ${worse.join("; ")}.`,
      ]
        .filter(Boolean)
        .join(" ") || "Too few answers yet to tell, so half the points.",
  };
}

export type Known = {
  companies: readonly Company[];
  fits: Record<string, FitSummary>;
  pipelines: Record<string, Pipeline>;
  personOf: (id: string) => Contact | undefined;
  refuses: (id: string) => boolean;
  /** Already on a list that somebody works from. */
  isTaken: (id: string) => boolean;
  articles: readonly NewsItem[];
  trends: readonly Trend[];
  today: string;
};

export function spotlight(
  known: Known,
  needs: readonly Need[],
  count: number,
  /** For somebody who asked for one town or kind: then a list of the same is what they want. */
  { isAsked = false, agencies = false } = {},
): { spots: Spot[]; matching: number } {
  const news = Map.groupBy(known.articles, ({ companyId }) => companyId);
  const age = ({ publishedOn, seenOn }: NewsItem) =>
    (Date.parse(known.today) - Date.parse(publishedOn ?? seenOn)) / 86_400_000;
  const spots: Spot[] = [];
  for (const company of known.companies) {
    const { id, segment, locations, phone, email } = company;
    const fit = known.fits[id];
    const pipeline = known.pipelines[id];
    if (
      !fit?.score ||
      // Agencies need another pitch, and chains seldom buy from somebody new.
      (segment === "agency" && !agencies) ||
      locations >= CHAIN ||
      // Only whom nobody is in touch with. The others are in the pipeline.
      pipeline?.last ||
      ["contacted", "replied", "meeting", "client", "notFit"].includes(
        pipeline?.stage ?? "",
      ) ||
      known.isTaken(id)
    )
      continue;
    const articles = news.get(id) ?? [];
    if (articles.some((a) => a.topic === "trouble" && age(a) <= TROUBLE))
      continue;
    const good = articles
      .filter((a) => GOOD_NEWS.has(a.topic) && age(a) <= FRESH)
      .toSorted((a, b) => age(a) - age(b))
      .at(0);
    const person = known.personOf(id) ?? null;
    const mayEmail = !!(person?.email ?? email) && !known.refuses(id);
    const has: Record<Need, boolean> = {
      ads: fit.adTag,
      footage: !!fit.footage,
      owner: seniority(person?.title ?? null) === 1,
      growing: locations > 1,
      news: !!good,
      reach: !!phone && mayEmail,
    };
    if (!needs.every((need) => has[need])) continue;
    const parts: Part[] = [
      {
        label: "Fit",
        points: Math.round((MAX.fit * fit.score) / 100),
        max: MAX.fit,
        reason: [
          `Fit ${fit.score} of 100.`,
          has.ads &&
            "Their site carries an ad tag, so they may be paying for ads.",
          has.footage && "Their site shows video or customer stories.",
        ]
          .filter(Boolean)
          .join(" "),
      },
      {
        label: "Right moment",
        points: good ? MAX.moment : fit.offers ? MAX.moment / 2 : 0,
        max: MAX.moment,
        reason: good
          ? `In the news: “${good.title}” (${good.publisher}).`
          : fit.offers
            ? "Offers or new products on their site, which call for new ads."
            : "No recent news or changing offers seen.",
        ...(good && { url: good.url }),
      },
      {
        label: "Who to ask for",
        points: !person ? 0 : has.owner ? MAX.person : 10,
        max: MAX.person,
        reason: person
          ? `${[person.name, person.title].filter(Boolean).join(", ")}.`
          : "Nobody is named yet.",
      },
      lessonFor(company, known.trends),
      {
        label: "Size",
        points: locations > 1 ? MAX.size : 0,
        max: MAX.size,
        reason:
          locations > 1
            ? `${locations} locations that could share the same ads.`
            : "One location.",
      },
      {
        label: "Reachable",
        points: has.reach ? MAX.reach : phone || mayEmail ? 3 : 0,
        max: MAX.reach,
        reason: has.reach
          ? "Phone and email known."
          : phone
            ? "Phone only."
            : mayEmail
              ? "Email only."
              : "No phone or email yet.",
      },
    ];
    const score = parts.reduce((sum, { points }) => sum + points, 0);
    spots.push({
      company,
      person,
      score,
      parts,
      has: NEED_KEYS.filter((need) => has[need]),
    });
  }
  spots.sort(
    (a, b) => b.score - a.score || a.company.name.localeCompare(b.company.name),
  );
  const seen = new Map<string, number>();
  const chosen: Spot[] = [];
  for (const spot of spots) {
    if (chosen.length === count) break;
    const { segment, city, province } = spot.company;
    const key = `${segment}/${city}/${province}`;
    if (!isAsked && (seen.get(key) ?? 0) >= ALIKE) continue;
    seen.set(key, (seen.get(key) ?? 0) + 1);
    chosen.push(spot);
  }
  return { spots: chosen, matching: spots.length };
}
