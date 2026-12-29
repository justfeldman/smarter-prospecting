/**
 * Which of our companies an article names. Many are called something ordinary, such as "Bloom", so a name only counts
 * with something else that fits. Some real news is missed because of that. That is better than wrong news in an email.
 */
import type { Company } from "../../data/model.ts";
import { COUNTRIES, type Country, regionName } from "../../lib/countries.ts";
import { siteOf } from "../../lib/sites.ts";
import type { Article } from "./sources.ts";

type Word = { text: string; lower: string; start: number; end: number };
const JOINED = /(?<=\p{L})['’.](?=\p{L})/gu;
const words = (text: string): Word[] =>
  [...text.matchAll(/[\p{L}\p{N}]+/gu)].map((m) => ({
    text: m[0],
    lower: m[0].toLowerCase(),
    start: m.index,
    end: m.index + m[0].length,
  }));
const tidy = (text: string) => text.replace(JOINED, "");

const LEGAL =
  /^(inc|incorporated|corp|corporation|company|co|llc|ltd|limited|lp|llp|pty|plc|holdings|group)$/;
const PEOPLE_OF: Record<Country, string[]> = {
  AU: ["australia", "australian", "australians", "aussie"],
  CA: ["canada", "canadian", "canadians"],
  US: [],
};

/** Words that articles write without a capital are ordinary. The news itself says which those are. */
export function ordinaryWords(articles: readonly Article[]): Set<string> {
  const counts = new Map<string, number>();
  for (const { text } of articles)
    for (const [word] of text.matchAll(/(?<![\p{L}\p{N}])\p{Ll}{2,}/gu))
      counts.set(word, (counts.get(word) ?? 0) + 1);
  const least = Math.max(2, Math.min(20, articles.length / 5000));
  return new Set(
    [...counts].filter(([, count]) => count >= least).map(([word]) => word),
  );
}

type Name = {
  company: Company;
  words: string[];
  /** Words that are not ordinary, nor a place. */
  telling: number;
  /** "PointFour": nobody else writes it so. */
  coined: boolean;
  town: string | null;
  near: string[];
};

function nameOf(company: Company, ordinary: Set<string>): Name | null {
  const written = tidy(
    company.name.replace(/\(.*?\)/g, " ").split(/\s[-–|/:]\s|\s[@,]/)[0],
  );
  const parts = words(written);
  while (parts.length > 1 && LEGAL.test(parts.at(-1)!.lower)) parts.pop();
  if (!parts.length) return null;
  const region = regionName(company.country, company.province).toLowerCase();
  const town = company.city?.toLowerCase() ?? null;
  const places = new Set(
    [
      region,
      town ?? "",
      COUNTRIES[company.country].label.toLowerCase(),
      ...PEOPLE_OF[company.country],
    ].flatMap((place) => place.split(" ")),
  );
  const list = parts.map(({ lower }) => lower);
  return {
    company,
    words: list,
    telling: list.filter(
      (word) => word.length >= 3 && !ordinary.has(word) && !places.has(word),
    ).length,
    coined: parts.length === 1 && /\p{Ll}\p{Lu}/u.test(parts[0].text),
    town: town && town.length >= 4 ? town : null,
    near: [region, ...PEOPLE_OF[company.country]].filter(Boolean),
  };
}

const isNamedAfter = (site: string, name: string): boolean => {
  const letters = site.replace(/[^a-z0-9]/g, "");
  return words(tidy(name)).some(
    ({ lower }) => lower.length >= 4 && letters.includes(lower),
  );
};

/** "Five Ways to Grow Your Shop": there a capital says nothing. */
function isTitleCase(line: Word[], from: number, to: number): boolean {
  const others = line.filter(
    ({ text }, i) => (i < from || i >= to) && text.length >= 4,
  );
  return (
    others.filter(({ text }) => /^\p{Lu}/u.test(text)).length >
    others.length * 0.6
  );
}

export type Match = {
  company: Company;
  article: Article;
  why: string;
  /** In the headline, and not only somewhere in the text. */ isSubject: boolean;
};

export function matchNews(
  articles: readonly Article[],
  companies: readonly Company[],
  ordinary = ordinaryWords(articles),
): Match[] {
  // Many names start with the same word, so they are found by two.
  const byStart = new Map<string, Name[]>();
  const bySite = new Map<string, Company>();
  for (const company of companies) {
    const site = siteOf(company.website);
    // Some directories give a video or a newspaper as the website.
    if (site && isNamedAfter(site, company.name)) bySite.set(site, company);
    const name = nameOf(company, ordinary);
    if (!name || (name.words.length === 1 && !name.coined)) continue;
    const start = name.words.slice(0, 2).join(" ");
    byStart.set(start, [...(byStart.get(start) ?? []), name]);
  }
  const found = new Map<string, Match>();
  const add = (
    company: Company,
    article: Article,
    why: string,
    isSubject: boolean,
  ) => {
    // Papers of one group carry the same article.
    // So can a chain have a shop in every town.
    const key = `${company.name.toLowerCase()} ${article.title.toLowerCase()}`;
    if (!found.has(key)) found.set(key, { company, article, why, isSubject });
  };
  for (const article of articles) {
    const from = siteOf(article.url);
    const both = `${article.title}\n${article.text}`;
    let all: string | null = null;
    for (const text of [article.title, article.text]) {
      const line = tidy(text);
      const list = words(line);
      for (const [from, word] of list.entries())
        for (const name of [
          ...(byStart.get(word.lower) ?? []),
          ...(byStart.get(`${word.lower} ${list[from + 1]?.lower}`) ?? []),
        ]) {
          const to = from + name.words.length;
          const span = list.slice(from, to);
          if (
            span.length < name.words.length ||
            !span.every(
              ({ text, lower }, i) =>
                lower === name.words[i] && /^[\p{Lu}\p{N}]/u.test(text),
            )
          )
            continue;
          const titled = isTitleCase(list, from, to);
          if (!titled && isPartOfMore(line, list, from, to)) continue;
          all ??= tidy(both).toLowerCase();
          const why = reason(name, article, all, titled);
          if (why) add(name.company, article, why, text === article.title);
        }
    }
    for (const [address] of both.matchAll(
      /(?<![a-z0-9.-])[a-z0-9-]+(?:\.[a-z0-9-]+)+/gi,
    )) {
      const site = siteOf(address);
      const company = bySite.get(site ?? "");
      // What they publish themselves is not news about them.
      if (company && site !== from)
        add(company, article, "It shows their web address", false);
    }
  }
  return [...found.values()];
}

/** "Bella Vista" in "Bella Vista Hospital" is somebody else. */
function isPartOfMore(
  line: string,
  list: Word[],
  from: number,
  to: number,
): boolean {
  const capital = (word?: Word) => !!word && /^\p{Lu}/u.test(word.text);
  const [before, after] = [list[from - 1], list[to]];
  return (
    (capital(after) && line.slice(list[to - 1].end, after.start) === " ") ||
    (capital(before) &&
      line.slice(before.end, list[from].start) === " " &&
      // "At Quillmont" begins a sentence.
      before.start > 0 &&
      !/[.!?:]\s*$/.test(line.slice(0, before.start)))
  );
}

function reason(
  { company, words, telling, coined, town, near }: Name,
  article: Article,
  text: string,
  titled: boolean,
): string | null {
  const has = (place: string) =>
    new RegExp(
      `(?<![\\p{L}])${place.replace(/[^\p{L} -]/gu, ".")}(?![\\p{L}])`,
      "u",
    ).test(text);
  const inTown = !!town && !words.includes(town) && has(town);
  const inCountry =
    article.country === company.country ||
    near.some((place) => !words.includes(place) && has(place));
  if (inTown && (telling || (words.length >= 3 && !titled)))
    return `It has their name and ${company.city}`;
  if (!inCountry) return null;
  // Two uncommon words can be a person, so they need the town. So do names of ordinary words.
  const isClear =
    coined || (telling >= 1 && words.length >= 3) || telling === 1;
  return isClear && (!titled || telling >= 1)
    ? `It has their name and is about ${COUNTRIES[company.country].label}`
    : null;
}
