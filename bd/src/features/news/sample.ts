/** A made-up edition, to show what the page looks like before there is any outreach. */
import type { Pipeline, Stage } from "../../data/model.ts";
import type { OutreachEvent } from "./edition.ts";
import type { NewsItem } from "./suggest.ts";
import type { Topic } from "./topics.ts";

const COMPANIES: [name: string, city: string, stage: Stage, next?: number][] = [
  ["Saltmarsh Swim", "Ballarat", "client", 6],
  ["Quillmont Outfitters", "Ballarat", "meeting", 3],
  ["Birchwell Activewear", "Geelong", "meeting", 4],
  ["Corrigan Fitness Studio", "Perth", "replied", 1],
  ["Tamsin Pilates", "Hamilton", "replied", 0],
  ["Larkfold Home", "Halifax", "replied", 6],
  ["Fenwick & Dale Jewellers", "Newcastle", "notFit"],
  ["Pellworth Footwear", "Geelong", "contacted", 1],
  ["Marrow Lane Vintage", "Halifax", "contacted", -1],
  ["Netherby Cycles", "Perth", "contacted", 2],
  ["Thistle & Vale", "Hamilton", "contacted", 5],
  ["Wickham Denim", "Newcastle", "contacted", 7],
];
/** Company, days ago, what, and the note. */
const LOG: [number, number, OutreachEvent["kind"], string][] = [
  [7, 12, "email", ""],
  [8, 11, "email", ""],
  ...COMPANIES.map((_, i): [number, number, "email", string] => [
    i,
    6 - (i % 2),
    "email",
    "",
  ]),
  [0, 4, "reply", "Re: we have hours of old footage"],
  [0, 3, "meeting", "Video call with the owner"],
  [1, 4, "call", "Spoke to the owner"],
  [5, 3, "reply", "Re: call me in the new year"],
  [2, 2, "meeting", "Coffee at their shop"],
  [4, 2, "reply", "Re: we have old clips, is that enough?"],
  [6, 2, "reply", "Asked us to stop."],
  [6, 2, "no", ""],
  [1, 1, "meeting", "Video call, bring two sample ads"],
  [0, 1, "client", ""],
  [3, 0, "reply", "Re: send examples please"],
];
const PRESS: [number, string, string, Topic][] = [
  [
    7,
    "Pellworth Footwear launches a trail range",
    "Sample Retail News",
    "launch",
  ],
  [
    4,
    "Tamsin Pilates opens a second studio",
    "Sample Business Daily",
    "opening",
  ],
  [8, "Marrow Lane Vintage named best small shop", "Sample Town Post", "award"],
];

export function sampleLog(today: string): {
  events: OutreachEvent[];
  pipelines: Record<string, Pipeline>;
  articles: NewsItem[];
} {
  const noon = (days: number) => {
    const date = new Date(`${today}T12:00:00`);
    date.setDate(date.getDate() + days);
    return date;
  };
  const day = (days: number) => noon(days).toLocaleDateString("en-CA");
  return {
    events: LOG.map(([i, ago, kind, text]) => ({
      companyId: String(i),
      company: COMPANIES[i][0],
      city: COMPANIES[i][1],
      at: noon(-ago).toISOString(),
      kind,
      text,
    })),
    pipelines: Object.fromEntries(
      COMPANIES.map(([, , stage, next], i) => [
        String(i),
        {
          stage,
          followUp: next === undefined ? null : day(next),
          tries: 1,
          last: null,
        },
      ]),
    ),
    articles: PRESS.map(([i, title, publisher, topic]) => ({
      id: String(i),
      companyId: String(i),
      company: COMPANIES[i][0],
      url: "",
      title,
      publisher,
      excerpt: "",
      publishedOn: today,
      seenOn: today,
      topic,
      matchedBy: "",
    })),
  };
}
