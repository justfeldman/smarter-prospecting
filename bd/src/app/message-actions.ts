"use server";

import { refresh } from "next/cache";
import type { FitSummary } from "@/data/model";
import { store } from "@/data/store";
import { startOfDay, today } from "@/data/today";
import {
  messageQueue,
  MESSAGES_PER_DAY,
  MOST_MESSAGES,
  writeMessage,
} from "@/features/instagram/messages";
import { nextFollowUp } from "@/features/outreach/plan";
import { type Country, isCountry } from "@/lib/countries";

export type Message = {
  companyId: string;
  company: string;
  place: string;
  account: string;
  fit?: FitSummary;
  isReminder: boolean;
  isGoodLead: boolean;
  text: string;
};
export type Messages = {
  messages: Message[];
  sentToday: number;
  hasSender: boolean;
};

/** The next accounts in a country to write to, each with its own message. */
export async function loadMessages(country: Country): Promise<Messages> {
  if (!isCountry(country)) throw new Error("Unknown country");
  const saved = await store();
  const [reviews, fits, pipelines, sender] = [
    await saved.instagramReviews(),
    await saved.fits(),
    await saved.pipelines(),
    await saved.sender(),
  ];
  const queue = messageQueue(
    (await saved.instagramAccounts()).filter(
      (item) => item.country === country,
    ),
    Object.fromEntries(
      Object.entries(reviews).filter(([, item]) => item.country === country),
    ),
    fits,
    pipelines,
    await saved.summaries(),
    today(),
  );
  const messages: Message[] = [];
  for (const { companyId, account } of queue) {
    if (messages.length === MESSAGES_PER_DAY) break;
    const record = await saved.record(companyId);
    // Agencies need another pitch, so a person writes to them.
    if (!record || record.company.segment === "agency") continue;
    const { company, answers } = record;
    const tries = pipelines[companyId]?.tries ?? 0;
    messages.push({
      companyId,
      company: company.name,
      place: [company.city, company.province].filter(Boolean).join(", "),
      account,
      fit: fits[companyId],
      isReminder: tries > 0,
      isGoodLead: reviews[companyId]?.verdict === "good",
      text: writeMessage(
        company,
        {
          adTag: fits[companyId]?.adTag ?? false,
          hasFootage: answers.footage === "yes",
        },
        sender,
        tries,
      ),
    });
  }
  const start = startOfDay();
  return {
    messages,
    sentToday: (await saved.allTouches()).filter(
      ({ kind, at }) => kind === "dm" && at >= start,
    ).length,
    hasSender: !!sender,
  };
}

/** The person says that they sent it. One reminder follows, then we leave them alone. */
export async function messageSent(
  companyId: string,
  text: string,
): Promise<void> {
  const saved = await store();
  const id = String(companyId);
  const record = await saved.record(id);
  if (!record) throw new Error("That business is not known.");
  const tries = record.pipeline?.tries ?? 0;
  await saved.logOutreach(
    id,
    "dm",
    String(text).trim().slice(0, 1000),
    tries + 1 < MOST_MESSAGES ? nextFollowUp("dm", tries, today()) : null,
  );
  refresh();
}
