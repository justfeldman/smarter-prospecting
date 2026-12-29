/** Where news comes from. All of it is free and offered for machines to read, so no key is needed. */
import { gunzipSync } from "node:zlib";
import * as cheerio from "cheerio";
import { EnvHttpProxyAgent, request } from "undici";
import type { Country } from "../../lib/countries.ts";
import { clean } from "../research/extract.ts";
import { Unavailable, type Web } from "../research/web.ts";

export type Article = {
  url: string;
  title: string;
  text: string;
  publisher: string;
  /** What the publisher states, or null. */
  publishedOn: string | null;
  seenOn: string;
  /** The country it writes about, when that is known. */
  country: Country | null;
};

export type Feed = { name: string; url: string; country: Country | null };
/** Publications about shops, beauty, gyms and marketing. Add another here. */
export const FEEDS: Feed[] = [
  {
    name: "Inside Retail Australia",
    url: "https://insideretail.com.au/feed",
    country: "AU",
  },
  {
    name: "SmartCompany",
    url: "https://www.smartcompany.com.au/feed/",
    country: "AU",
  },
  {
    name: "Dynamic Business",
    url: "https://dynamicbusiness.com/feed",
    country: "AU",
  },
  { name: "Mumbrella", url: "https://mumbrella.com.au/feed", country: "AU" },
  { name: "B&T", url: "https://www.bandt.com.au/feed/", country: "AU" },
  {
    name: "Professional Beauty",
    url: "https://www.professionalbeauty.com.au/feed/",
    country: "AU",
  },
  {
    name: "Retail Insider",
    url: "https://retail-insider.com/feed/",
    country: "CA",
  },
  { name: "BetaKit", url: "https://betakit.com/feed/", country: "CA" },
  {
    name: "Retail Dive",
    url: "https://www.retaildive.com/feeds/news/",
    country: "US",
  },
  {
    name: "Modern Retail",
    url: "https://www.modernretail.co/feed/",
    country: "US",
  },
  { name: "Glossy", url: "https://www.glossy.co/feed/", country: "US" },
  {
    name: "Athletech News",
    url: "https://athletechnews.com/feed/",
    country: "US",
  },
  {
    name: "American Spa",
    url: "https://www.americanspa.com/rss.xml",
    country: "US",
  },
  {
    name: "PR Newswire, consumer products",
    url: "https://www.prnewswire.com/rss/consumer-products-retail-latest-news/consumer-products-retail-latest-news-list.rss",
    country: null,
  },
];
export const WORLD = "World news (GDELT)";

const TEXT = 1500;
const isWeb = (url: string) => /^https?:\/\//.test(url);
/** Feeds carry web pages inside their XML. */
const plainText = (html: string) =>
  clean(cheerio.load(html.replace(/<(p|br|li|h\d)\b/g, " <$1")).text());

export function parseFeed(xml: string, feed: Feed, now: Date): Article[] {
  const $ = cheerio.load(xml, { xml: true });
  const today = now.toISOString().slice(0, 10);
  return $("item, entry")
    .toArray()
    .flatMap((item) => {
      const one = (tag: string) => $(item).children(tag).first().text().trim();
      const link = $(item).children("link").first();
      const url = link.attr("href") ?? link.text().trim();
      const title = plainText(one("title"));
      if (!title || !isWeb(url)) return [];
      const moment = Date.parse(
        one("pubDate") || one("published") || one("updated"),
      );
      const day = Number.isNaN(moment)
        ? null
        : new Date(moment).toISOString().slice(0, 10);
      const [text] = [
        one("content\\:encoded"),
        one("content"),
        one("description"),
        one("summary"),
      ].toSorted((a, b) => b.length - a.length);
      return [
        {
          url,
          title,
          text: plainText(text).slice(0, TEXT),
          publisher: feed.name,
          // A date after today is a template's.
          publishedOn: day && day <= today ? day : null,
          seenOn: today,
          country: feed.country,
        },
      ];
    });
}

export async function readFeed(
  web: Web,
  feed: Feed,
  now: Date,
): Promise<Article[]> {
  const page = await web.read(feed.url);
  if (page.status >= 300)
    throw new Unavailable(`It answered with HTTP ${page.status}`);
  const articles = parseFeed(page.body, feed, now);
  if (!articles.length) throw new Unavailable("It had no articles to read");
  return articles;
}

const BASE = "https://data.gdeltproject.org/gdeltv3/gal";
const QUARTER = 15 * 60_000;
/** Files appear for the first minutes of each quarter hour. */
const MINUTES = [1, 2, 3, 4];
/** The newest files are still being written. */
const DELAY = 60 * 60_000;
const DAY = 86_400_000;
/** The first reading, and the most that a later one catches up on. */
export const FIRST = DAY;
const MOST = 3 * DAY;
const AT_ONCE = 8;

/** What an outlet's address says about its country. */
const countryOf = (domain: string): Country | null =>
  domain.endsWith(".au") ? "AU" : domain.endsWith(".ca") ? "CA" : null;

export function parseWorld(content: string): Article[] {
  return content.split("\n").flatMap((line) => {
    // Most articles are in other languages, and reading them is slow.
    if (!line.includes('"en"')) return [];
    let item: Record<string, string | undefined>;
    try {
      item = JSON.parse(line);
    } catch {
      return [];
    }
    const { url = "", title, desc, date, lang, domain = "" } = item;
    const seen = /^\d{4}-\d\d-\d\d/.exec(date ?? "")?.[0];
    if (lang !== "en" || !title?.trim() || !isWeb(url) || !seen) return [];
    return [
      {
        url,
        title: clean(title),
        text: clean(desc ?? "").slice(0, TEXT),
        publisher: item.outletName || domain,
        // GDELT says when it saw an article, not when it was published.
        publishedOn: null,
        seenOn: seen,
        country: countryOf(domain),
      },
    ];
  });
}

/** GDELT's list of the world's online news since then: headline, summary and address. */
export async function readWorld(
  since: string | null,
  now: Date,
): Promise<{ articles: Article[]; until: string }> {
  const quarter = (time: number) => Math.floor(time / QUARTER) * QUARTER;
  const end = quarter(now.getTime() - DELAY);
  const start = quarter(
    since
      ? Math.max(Date.parse(since), end - MOST)
      : Math.min(end, now.getTime() - FIRST),
  );
  const names: string[] = [];
  for (let time = start; time < end; time += QUARTER)
    for (const minute of MINUTES)
      names.push(
        new Date(time + minute * 60_000)
          .toISOString()
          .replace(/\D/g, "")
          .slice(0, 12),
      );
  const dispatcher = new EnvHttpProxyAgent();
  const articles: Article[] = [];
  const worker = async () => {
    for (let name = names.pop(); name; name = names.pop()) {
      const { statusCode, body } = await request(
        `${BASE}/${name}00.gal.json.gz`,
        {
          dispatcher,
          signal: AbortSignal.timeout(60_000),
        },
      ).catch(() => {
        throw new Unavailable("It could not be reached");
      });
      // Most minutes have no file.
      if (statusCode === 404) await body.dump();
      else if (statusCode !== 200)
        throw new Unavailable(`It answered with HTTP ${statusCode}`);
      else
        for (const article of parseWorld(
          gunzipSync(Buffer.from(await body.arrayBuffer())).toString(),
        ))
          articles.push(article);
    }
  };
  try {
    await Promise.all(Array.from({ length: AT_ONCE }, worker));
  } finally {
    await dispatcher.close();
  }
  return { articles, until: new Date(end).toISOString() };
}
