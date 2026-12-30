import type {
  Answers,
  Company,
  Evidence,
  EvidenceKind,
  FitSummary,
  Priority,
  Question,
} from "../../data/model.ts";
import { CHAIN } from "../../lib/segments.ts";

/**
 * The five questions that decide whether a business needs us, and how each is scored. Every point has a reason
 * the user can read. Change the weights here and nowhere else.
 */
export type Criterion = {
  label: string;
  points: number;
  max: number;
  /** What was seen, or what to do next when nothing was. */
  reasons: { text: string; evidence?: Evidence }[];
  /** The question whose answer replaces our estimate. */
  question?: Question;
};

export type Fit = {
  score: number;
  priority: Priority;
  criteria: Criterion[];
  drawbacks: string[];
};

export const PRIORITIES = {
  high: { label: "High", from: 60 },
  medium: { label: "Medium", from: 35 },
  low: { label: "Low", from: 0 },
} as const;

export const QUESTIONS: Record<Question, string> = {
  ads: "Are ads running now?",
  footage: "Do they have footage to reuse?",
  capacity: "Do they struggle to make enough new ads?",
};

const DRAWBACK = 25;

const TEXT: Record<EvidenceKind, string> = {
  metaTag: "Facebook and Instagram ad tag",
  tiktokTag: "TikTok ad tag",
  googleAds: "Google Ads tag",
  analytics: "Website analytics",
  video: "Video on their site",
  instagram: "Instagram account",
  tiktok: "TikTok account",
  youtube: "YouTube channel",
  shop: "Sells online",
  booking: "Books or signs up online",
  offers: "Changing offers or new products",
  stories: "Customer stories or before-and-afters",
  paidSocial: "Runs social ads for clients",
  paidSearch: "Runs search or other paid ads for clients",
  adCreative: "Makes video or ad creative",
  clients: "Shows client work",
  results: "Talks about measured results",
  unnamed: "The site never mentions this name",
};

type Rule = {
  label: string;
  max: number;
  question?: Question;
  /** Points for each thing seen, up to the maximum. */
  points: Partial<Record<EvidenceKind, number>>;
  missing: string;
};

const DECISION_MAKER = 5;

const BUSINESS: Rule[] = [
  {
    label: "Paid acquisition",
    max: 35,
    question: "ads",
    points: { metaTag: 25, tiktokTag: 25, googleAds: 10 },
    missing: "No ad tag seen. It can be hidden, so check the Ad Library.",
  },
  {
    label: "Existing content",
    max: 20,
    question: "footage",
    points: { video: 7, tiktok: 7, instagram: 6, stories: 4, youtube: 3 },
    missing: "No video or social account seen on their site.",
  },
  {
    label: "Constant need for new ads",
    max: 15,
    points: { offers: 8, shop: 5 },
    missing: "No changing offers seen.",
  },
  {
    label: "Commercial opportunity",
    max: 15,
    points: { shop: 7, booking: 7, analytics: 3 },
    missing: "No online sales, booking or decision-maker seen.",
  },
  {
    label: "Testing bottleneck",
    max: 15,
    question: "capacity",
    points: {},
    missing: "Nobody can see this from outside. Ask on the call.",
  },
];

// An agency's own site does not show its clients' ads, so it is read for what it sells.
const AGENCY_POINTS: Pick<Rule, "points" | "missing">[] = [
  {
    points: { paidSocial: 30, paidSearch: 15 },
    missing: "Their site does not mention paid ads.",
  },
  {
    points: { adCreative: 16, video: 6 },
    missing: "Their site does not mention video or ad creative.",
  },
  { points: { clients: 10 }, missing: "No client work seen." },
  {
    points: { results: 9, analytics: 3 },
    missing: "No measured results or decision-maker seen.",
  },
  {
    points: {},
    missing: "Nobody can see this from outside. Ask on the call.",
  },
];
const AGENCY: Rule[] = BUSINESS.map((rule, index) => ({
  ...rule,
  ...AGENCY_POINTS[index],
}));

export function scoreFit(
  company: Pick<Company, "segment" | "locations">,
  evidence: readonly Evidence[],
  answers: Answers = {},
  hasDecisionMaker = false,
): Fit {
  const byKind = new Map(evidence.map((item) => [item.kind, item]));
  const criteria = (company.segment === "agency" ? AGENCY : BUSINESS).map(
    ({ label, max, question, points, missing }): Criterion => {
      const answer = question && answers[question];
      const reasons: Criterion["reasons"] = [];
      let sum = 0;
      for (const [kind, value] of Object.entries(points)) {
        const item = byKind.get(kind as EvidenceKind);
        if (!item) continue;
        sum += value;
        reasons.push({ text: TEXT[item.kind], evidence: item });
      }
      if (label === "Constant need for new ads" && company.locations > 1) {
        sum += 5;
        reasons.push({ text: `${company.locations} locations` });
      }
      if (label === "Commercial opportunity" && hasDecisionMaker) {
        sum += DECISION_MAKER;
        reasons.push({ text: "A decision-maker is named" });
      }
      if (answer) {
        sum = answer === "yes" ? max : 0;
        reasons.unshift({
          text: answer === "yes" ? "You confirmed this" : "You ruled this out",
        });
      }
      if (!reasons.length) reasons.push({ text: missing });
      return { label, max, question, reasons, points: Math.min(sum, max) };
    },
  );
  const drawbacks = [
    company.locations >= CHAIN &&
      `Large chain with ${company.locations} locations. It seldom buys from a new supplier.`,
    byKind.has("unnamed") &&
      "Their site never mentions this name, so it may belong to someone else.",
  ].filter((text) => text !== false);
  const total = criteria.reduce((sum, { points }) => sum + points, 0);
  const score = Math.max(0, total - drawbacks.length * DRAWBACK);
  return { score, priority: priorityOf(score), criteria, drawbacks };
}

function priorityOf(score: number): Priority {
  return score >= PRIORITIES.high.from
    ? "high"
    : score >= PRIORITIES.medium.from
      ? "medium"
      : "low";
}

/** Best first. Unscored companies come next, then sites that could not be read. */
export function compareFit(a?: FitSummary, b?: FitSummary): number {
  const rank = (fit?: FitSummary) =>
    fit?.score ?? (fit?.status === "unavailable" ? -2 : -1);
  return rank(b) - rank(a);
}

/** What a list says about a site beside its score. */
export function seenIn(
  evidence: readonly Pick<Evidence, "kind">[],
): Pick<FitSummary, "adTag" | "footage" | "offers"> {
  const has = (...kinds: EvidenceKind[]) =>
    evidence.some(({ kind }) => kinds.includes(kind));
  return {
    adTag: has("metaTag", "tiktokTag", "googleAds"),
    footage: has("video", "stories"),
    offers: has("offers"),
  };
}
