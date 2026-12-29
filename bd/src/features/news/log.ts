import type { Store } from "@/data/app-store";
import { workspaceOf } from "@/data/store";
import { latestArticles } from "@platform/news.ts";
import { outreachEvents } from "@platform/progress.ts";
import type { OutreachEvent } from "./edition";
import type { NewsItem } from "./suggest";
import { isTopic } from "./topics";

const ARTICLES = 500;

/** What the newspaper is made from. The preview has its own version of this. */
export async function readLog(
  saved: Store,
): Promise<{ events: OutreachEvent[]; articles: NewsItem[] }> {
  const { database, session } = workspaceOf(saved);
  const articles = await latestArticles(database, session, ARTICLES);
  return {
    events: await outreachEvents(database, session),
    articles: articles.map(({ topic, ...item }) => ({
      ...item,
      topic: isTopic(topic) ? topic : "other",
    })),
  };
}
