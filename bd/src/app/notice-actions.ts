"use server";

import { store } from "@/data/store";
import { readLog } from "@/features/news/log";
import { type Centre, centreOf } from "@/features/notices/notices";
import { saveSeen, seenAt } from "@/features/notices/seen";

/** What companies answered, for whoever is asking. */
export async function loadNotices(): Promise<Centre> {
  const saved = await store();
  const { events } = await readLog(saved);
  return centreOf(
    events,
    await saved.pipelines(),
    await seenAt(saved),
    new Date().toISOString(),
  );
}

/** Everything up to this notice has been seen. */
export async function markNoticesSeen(at: string): Promise<void> {
  const time = Date.parse(at);
  if (Number.isNaN(time)) return;
  await saveSeen(await store(), new Date(time).toISOString());
}
