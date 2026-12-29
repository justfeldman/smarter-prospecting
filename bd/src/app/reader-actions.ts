"use server";

import { refresh } from "next/cache";
import { store, workspace } from "@/data/store";
import { refreshNews } from "@/features/news/refresh";
import { type Trace, traceWebsite } from "@/features/research/trace";
import { markWrong } from "@platform/news.ts";

/** Reads all news in the background. The page shows how it goes. */
export async function getNews(): Promise<void> {
  void refreshNews(await store()).catch(console.error);
  refresh();
}

/** The article is about somebody else. */
export async function notThem(articleId: string): Promise<void> {
  const { database, session } = await workspace();
  await markWrong(database, session, String(articleId));
  refresh();
}

/** Reads one website now and shows every step. Nothing is saved. */
export async function testWebsite(form: FormData): Promise<Trace> {
  await store();
  return traceWebsite(
    String(form.get("website") ?? "")
      .trim()
      .slice(0, 300),
    String(form.get("name") ?? "")
      .trim()
      .slice(0, 200),
  );
}
