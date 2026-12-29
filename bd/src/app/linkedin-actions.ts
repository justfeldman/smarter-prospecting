"use server";

import { refresh } from "next/cache";
import type { LinkedInMessage } from "@/data/model";
import { store } from "@/data/store";
import { today } from "@/data/today";
import { nextPeople } from "@/features/linkedin/pick";
import {
  angleOf,
  LONGEST,
  profileOf,
  writeAfter,
  writeInvitation,
} from "@/features/linkedin/write";
import { readLog } from "@/features/news/log";
import { byCompany } from "@/features/outreach/campaign";
import { nextFollowUp } from "@/features/outreach/plan";
import { isCountry } from "@/lib/countries";

type Answer = { error?: string };
const UNKNOWN = { error: "That message is gone. Reload the page." };
/** What a normal message may hold. */
const LETTER = 2000;
/** How many are prepared in one go. */
const BATCH = 20;
/** Days until we look again whether they accepted. */
const LOOK_AGAIN = 7;

const now = () => new Date().toISOString();

/** Writes a draft to one person at a company. A person reads it before it goes anywhere. */
export async function prepareLinkedIn(
  companyId: string,
  name: string,
): Promise<Answer> {
  const saved = await store();
  const id = String(companyId);
  const record = await saved.record(id);
  const person = record?.contacts.find((contact) => contact.name === name);
  if (!record || !person) return { error: "That person is not known." };
  const { articles } = await readLog(saved);
  const angle = angleOf(record, articles, today());
  await saved.saveLinkedIn(id, {
    person: person.name,
    title: person.title,
    profileUrl: null,
    angle: angle?.found ?? null,
    text: writeInvitation(person.name, record.company, angle?.hook ?? null),
    status: "draft",
    at: now(),
  });
  refresh();
  return {};
}

/** Drafts for the next best people in a country. */
export async function prepareNext(
  country: string,
): Promise<Answer & { prepared?: number }> {
  if (!isCountry(country)) return { error: "Choose a country." };
  const saved = await store();
  const chosen = nextPeople(
    await saved.companies(country),
    byCompany(await saved.contacts()),
    await saved.fits(),
    await saved.pipelines(),
    await saved.summaries(),
    await saved.linkedIn(),
    BATCH,
  );
  const { articles } = await readLog(saved);
  for (const { company, person } of chosen) {
    const record = (await saved.record(company.id))!;
    const angle = angleOf(record, articles, today());
    await saved.saveLinkedIn(company.id, {
      person: person.name,
      title: person.title,
      profileUrl: null,
      angle: angle?.found ?? null,
      text: writeInvitation(person.name, company, angle?.hook ?? null),
      status: "draft",
      at: now(),
    });
  }
  refresh();
  return { prepared: chosen.length };
}

/** Keeps what the person changed. Approved, it is on the phone's list. */
export async function saveInvitation(
  companyId: string,
  words: string,
  link: string,
  isApproved: boolean,
): Promise<Answer> {
  const saved = await store();
  const id = String(companyId);
  const message = (await saved.linkedIn())[id];
  if (!message || !["draft", "approved"].includes(message.status))
    return UNKNOWN;
  const text = String(words).trim();
  if (!text || text.length > LONGEST)
    return { error: `An invitation holds 1 to ${LONGEST} characters.` };
  const profileUrl = String(link).trim() ? profileOf(String(link)) : null;
  if (String(link).trim() && !profileUrl)
    return {
      error: "Paste the link of their own page. It has linkedin.com/in/ in it.",
    };
  await saved.saveLinkedIn(id, {
    ...message,
    text,
    profileUrl,
    status: isApproved ? "approved" : "draft",
    at: now(),
  });
  refresh();
  return {};
}

export async function removeLinkedIn(companyId: string): Promise<void> {
  await (await store()).saveLinkedIn(String(companyId), null);
  refresh();
}

export type LinkedInStep = "sent" | "accepted" | "notYet" | "messaged" | "stop";
/** Which steps may follow which status, so that a stale screen changes nothing. */
const FROM: Record<LinkedInStep, LinkedInMessage["status"]> = {
  sent: "approved",
  accepted: "sent",
  notYet: "sent",
  messaged: "accepted",
  stop: "sent",
};

/** The person says what they did on LinkedIn, or what they saw there. */
export async function linkedInStep(
  companyId: string,
  step: LinkedInStep,
  words = "",
): Promise<Answer> {
  const saved = await store();
  const id = String(companyId);
  const record = await saved.record(id);
  const message = record?.linkedin;
  if (!record || !message || message.status !== FROM[step]) return UNKNOWN;
  const day = today();
  const text = String(words).trim().slice(0, LETTER) || message.text;
  const next = (more: Partial<LinkedInMessage>) =>
    saved.saveLinkedIn(id, { ...message, at: now(), ...more });
  switch (step) {
    case "sent":
    case "messaged":
      await saved.logOutreach(
        id,
        "linkedin",
        text,
        nextFollowUp("linkedin", record.pipeline?.tries ?? 0, day),
      );
      await next({ text, status: step === "sent" ? "sent" : "done" });
      break;
    case "accepted":
      await next({
        text: writeAfter(message.person, record.company, await saved.sender()),
        status: "accepted",
        acceptedAt: now(),
      });
      await saved.saveFollowUp(id, day);
      break;
    case "notYet": {
      const date = new Date(`${day}T00:00:00Z`);
      date.setUTCDate(date.getUTCDate() + LOOK_AGAIN);
      await saved.saveFollowUp(id, date.toISOString().slice(0, 10));
      break;
    }
    case "stop":
      await next({ status: "done" });
      await saved.saveFollowUp(id, null);
  }
  refresh();
  return {};
}
