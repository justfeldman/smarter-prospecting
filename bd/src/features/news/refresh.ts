/** Reads every news source, keeps what names our companies, and shows how it is going. */
import { setTimeout } from "node:timers/promises";
import type { Store } from "@/data/app-store";
import type { Company } from "@/data/model";
import { workspaceOf } from "@/data/store";
import { Unavailable, Web } from "@/features/research/web";
import { COUNTRY_KEYS } from "@/lib/countries";
import { saveArticles, saveSource, sourceStates } from "@platform/news.ts";
import { type Match, matchNews, ordinaryWords } from "./match";
import { type Article, FEEDS, readFeed, readWorld, WORLD } from "./sources";
import { topicOf } from "./topics";

const EXCERPT = 300;
const SLICE = 20_000;
const shared = globalThis as { newsStep?: string | null };
/** What the reading is doing, or null when it is not running. */
export const newsStep = () => shared.newsStep ?? null;

/** The companies worth following: in a list, in touch with us, or with a website that we have read. */
async function followed(store: Store): Promise<Company[]> {
  const companies = new Map(
    (await store.savedCompanies()).map((company) => [company.id, company]),
  );
  const fits = await store.fits();
  for (const country of COUNTRY_KEYS)
    for (const company of await store.companies(country))
      if (typeof fits[company.id]?.score === "number")
        companies.set(company.id, company);
  return [...companies.values()];
}

/** Reads the news once, unless it is being read. A source that fails does not stop the others. */
export async function refreshNews(store: Store): Promise<void> {
  if (shared.newsStep) return;
  shared.newsStep = "Reading publications";
  try {
    const { database, session } = workspaceOf(store);
    const now = new Date();
    const before = new Map(
      (await sourceStates(database, session)).map((s) => [s.name, s]),
    );
    const articles: Article[] = [];
    const read = async (
      name: string,
      work: () => Promise<{ articles: Article[]; until: string }>,
    ) => {
      const state = { name, readAt: now.toISOString() };
      try {
        const { articles: found, until } = await work();
        articles.push(...found);
        return {
          ...state,
          readUntil: until,
          articles: found.length,
          problem: null,
        };
      } catch (error) {
        if (!(error instanceof Unavailable)) console.error(error);
        return {
          ...state,
          readUntil: null,
          articles: 0,
          problem:
            error instanceof Unavailable
              ? error.message
              : "It could not be understood",
        };
      }
    };
    const web = new Web();
    const states = await Promise.all(
      FEEDS.map((feed) =>
        read(feed.name, async () => ({
          articles: await readFeed(web, feed, now),
          until: now.toISOString(),
        })),
      ),
    );
    shared.newsStep = "Reading the world’s news";
    states.push(
      await read(WORLD, () =>
        readWorld(before.get(WORLD)?.readUntil ?? null, now),
      ),
    );
    shared.newsStep = `Comparing ${articles.length.toLocaleString("en-CA")} articles with your companies`;
    const companies = await followed(store);
    const ordinary = ordinaryWords(articles);
    const matches: Match[] = [];
    for (let from = 0; from < articles.length; from += SLICE) {
      matches.push(
        ...matchNews(articles.slice(from, from + SLICE), companies, ordinary),
      );
      // The app answers others in between.
      await setTimeout(1);
    }
    await saveArticles(
      database,
      session,
      matches.map(({ company, article, why, isSubject }) => ({
        companyId: company.id,
        url: article.url,
        title: article.title.slice(0, 300),
        publisher: article.publisher.slice(0, 100),
        excerpt: article.text.slice(0, EXCERPT),
        publishedOn: article.publishedOn,
        seenOn: article.seenOn,
        topic: isSubject
          ? topicOf(article.title, article.text.slice(0, EXCERPT))
          : "mention",
        matchedBy: why,
      })),
    );
    // Last, so that an interrupted reading is done again.
    for (const state of states) await saveSource(database, session, state);
  } finally {
    shared.newsStep = null;
  }
}
