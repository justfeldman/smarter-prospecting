import type { Store } from "@/data/app-store";
import { today } from "@/data/today";
import { byCompany } from "./campaign";
import { newMessages } from "./outlook";
import { nextFollowUp } from "./plan";
import { findReplies, type Message } from "./replies";

/** Logs the answers among these messages. Only the subject is kept. */
export async function saveReplies(
  store: Store,
  messages: readonly Message[],
): Promise<{ replies: number; refusals: number }> {
  const found = findReplies(
    messages,
    await store.savedCompanies(),
    byCompany(await store.contacts()),
    await store.pipelines(),
    await store.allTouches(),
  );
  for (const { companyId, kind, subject } of found) {
    const no = kind === "no";
    await store.logOutreach(
      companyId,
      "reply",
      `${no ? "Asked us to stop. " : ""}${subject}`,
      no ? null : nextFollowUp("reply", 0, today()),
    );
    if (no) await store.saveStage(companyId, "notFit");
  }
  const refusals = found.filter(({ kind }) => kind === "no").length;
  return { replies: found.length - refusals, refusals };
}

/** Looks in the connected Outlook inbox. Null when there is none. */
export async function checkOutlook(store: Store) {
  const inbox = await newMessages(store.userId);
  if (!inbox) return null;
  const result = await saveReplies(store, inbox.messages);
  await inbox.done();
  return result;
}
