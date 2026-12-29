import type { Evidence, EvidenceKind } from "../../data/model.ts";

/**
 * What a page's code and words show. Tags can be hidden behind a consent banner or a tag manager,
 * so a missing one means "not seen", never "they do not advertise".
 */
const CODE: [EvidenceKind, RegExp][] = [
  [
    "metaTag",
    /connect\.facebook\.net\/[^"'\s]*fbevents|fbq\(\s*['"]init|facebook\.com\/tr\?|pixel_type\\?":\\?"facebook_pixel/i,
  ],
  ["tiktokTag", /analytics\.tiktok\.com|ttq\.(load|page)\(/i],
  [
    "googleAds",
    /['"/=]AW-\d{6,}|googleadservices\.com\/pagead|google_conversion_id/i,
  ],
  [
    "analytics",
    /googletagmanager\.com\/(gtm|gtag)|google-analytics\.com|['"]G-[A-Z0-9]{8,}/i,
  ],
  [
    "video",
    /<video\b|youtube(-nocookie)?\.com\/embed|player\.vimeo\.com|fast\.wistia/i,
  ],
  [
    "instagram",
    /instagram\.com\/(?!(?:p|reels?|explore|embed|static|accounts|tv)\b|(?:wix|shopify|squarespace|o1|https|en_us)(?![\w.]))[\w.]{2,}/i,
  ],
  ["tiktok", /tiktok\.com\/@[\w.]+/i],
  ["youtube", /youtube\.com\/(channel\/|c\/|user\/|@)[\w-]+/i],
  [
    "shop",
    /cdn\.shopify\.com|woocommerce|bigcommerce\.com|href=["'][^"']*\/(cart|panier)\b/i,
  ],
];
const WORDS: [EvidenceKind, RegExp][] = [
  [
    "booking",
    /\b(book (now|online|an? |your )|request an? (appointment|consultation)|free (trial|consultation|class|week)|join (now|today)|start your (free )?trial|r[ée]serve[rz]? |prendre rendez-vous|prenez rendez-vous|essai gratuit)/i,
  ],
  [
    "offers",
    /(\b\d{1,2} ?% (off|de rabais)|\b(new arrivals|limited[- ]time|on sale|shop (the )?sale|flash sale|boxing (day|week)|black friday|this month.s (offer|special)s?|monthly specials?|promotions?|nouveaut[ée]s|soldes)\b)/i,
  ],
  [
    "stories",
    /\b(testimonials?|customer (stories|reviews)|before (and|&) after|transformations?|real results|success stories|t[ée]moignages?|avant[- ]apr[èe]s)\b/i,
  ],
];
const AGENCY_WORDS: [EvidenceKind, RegExp][] = [
  [
    "paidSocial",
    /\b(paid social|(facebook|meta|instagram|tiktok|social media) (ads?|advertising)|performance (marketing|creative))\b/i,
  ],
  [
    "paidSearch",
    /\b(ppc|pay[- ]per[- ]click|google ads|adwords|paid (media|search|ads)|media buying)\b/i,
  ],
  [
    "adCreative",
    /\b(video (production|marketing|editing|content)|ugc|user[- ]generated|ad creatives?|creative (production|testing))\b/i,
  ],
  [
    "clients",
    /\b(case stud(y|ies)|our (clients|work)|e-?commerce|shopify|dtc|client results)\b/i,
  ],
  [
    "results",
    /\b(roas|roi|return on (ad|investment)|conversions?|cost per)\b/i,
  ],
];

export function findEvidence(
  html: string,
  lines: string[],
  url: string,
): Evidence[] {
  const found: Evidence[] = [];
  for (const [kind, pattern] of CODE) {
    const match = pattern.exec(html);
    if (match) found.push({ kind, quote: match[0].slice(0, 80), url });
  }
  for (const [kind, pattern] of [...WORDS, ...AGENCY_WORDS]) {
    const line = lines.find((text) => pattern.test(text));
    if (line) found.push({ kind, quote: around(line, pattern), url });
  }
  return found;
}

/** The first page that shows a thing is enough. */
export function mergeEvidence(all: Evidence[]): Evidence[] {
  const byKind = new Map<EvidenceKind, Evidence>();
  for (const item of all)
    if (!byKind.has(item.kind)) byKind.set(item.kind, item);
  return [...byKind.values()];
}

function around(line: string, pattern: RegExp): string {
  if (line.length <= 120) return line;
  const at = pattern.exec(line)!.index;
  const from = Math.max(0, line.lastIndexOf(" ", Math.max(0, at - 40)));
  const to = line.indexOf(" ", at + 70);
  return `${from ? "…" : ""}${line.slice(from, to < 0 ? undefined : to).trim()}${to < 0 ? "" : "…"}`;
}
