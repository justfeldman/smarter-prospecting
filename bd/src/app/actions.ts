"use server";

import { refresh } from "next/cache";
import { store } from "@/data/store";
import { today } from "@/data/today";
import type { OutreachKind, Question, Stage } from "@/data/model";
import { OUTREACH } from "@/features/outreach/plan";
import { type Reason, REASONS } from "@/features/outreach/templates";
import { startChecks, startResearch } from "@/features/research/runner";

/** Adds companies to the daily list that Outbound works from. Returns how many were added. */
export async function addToToday(companyIds: string[]): Promise<number> {
  return add(today(), true, companyIds);
}

/** Adds companies to a named list, making the list if it is new. */
export async function saveToList(
  listName: string,
  companyIds: string[],
): Promise<number> {
  const name = String(listName).trim().slice(0, 80);
  if (!name) throw new Error("A list needs a name");
  return add(name, false, companyIds);
}

async function add(name: string, isDaily: boolean, companyIds: string[]) {
  const saved = await store();
  const added = await saved.addToList(
    await saved.createList(name, isDaily),
    companyIds.map(String),
  );
  refresh();
  return added;
}

export async function removeFromList(listId: string, companyId: string) {
  await (await store()).removeFromList(String(listId), String(companyId));
  refresh();
}

export async function deleteList(listId: string) {
  await (await store()).deleteList(String(listId));
  refresh();
}

/** Researches the companies that have not been, or one again. Returns how many are waiting. */
export async function research(
  companyIds: string[],
  again = false,
): Promise<number> {
  const queued = await (
    await store()
  ).queueResearch(companyIds.map(String), again === true);
  startResearch();
  refresh();
  return queued;
}

/** Reads home pages to score companies. Returns how many are waiting. */
export async function checkFit(companyIds: string[]): Promise<number> {
  const queued = await (
    await store()
  ).queueChecks(companyIds.slice(0, 500).map(String));
  startChecks();
  refresh();
  return queued;
}

export async function saveAnswer(
  companyId: string,
  question: Question,
  answer: "yes" | "no" | null,
) {
  await (await store()).saveAnswer(String(companyId), question, answer);
  refresh();
}

export async function saveStage(companyId: string, stage: Stage | null) {
  await (await store()).saveStage(String(companyId), stage);
  refresh();
}

export async function saveFollowUp(companyId: string, date: string | null) {
  if (date !== null && !/^\d{4}-\d\d-\d\d$/.test(date))
    throw new Error("That is not a date");
  await (await store()).saveFollowUp(String(companyId), date);
  refresh();
}

export async function logOutreach(
  companyId: string,
  kind: OutreachKind,
  text: string,
  followUp: string | null,
  reason: Reason | null = null,
) {
  if (!Object.hasOwn(OUTREACH, kind)) throw new Error("Unknown outreach");
  if (reason !== null && !Object.hasOwn(REASONS, reason))
    throw new Error("Unknown reason");
  if (followUp !== null && !/^\d{4}-\d\d-\d\d$/.test(followUp))
    throw new Error("That is not a date");
  await (
    await store()
  ).logOutreach(
    String(companyId),
    kind,
    String(text).trim().slice(0, 500),
    followUp,
    reason,
  );
  refresh();
}

export async function saveSender(form: FormData) {
  const field = (name: string) =>
    String(form.get(name) ?? "")
      .trim()
      .slice(0, 200);
  const sender = {
    name: field("name"),
    business: field("business"),
    address: field("address"),
  };
  if (!sender.name || !sender.business || !sender.address)
    throw new Error("All three are needed");
  await (await store()).saveSender(sender);
  refresh();
}

export async function setTop(
  listId: string,
  companyId: string,
  isTop: boolean,
) {
  if (
    !(await (
      await store()
    ).setTop(String(listId), String(companyId), isTop === true))
  )
    throw new Error("This company cannot be chosen");
  refresh();
}

export async function suggestTop(listId: string) {
  await (await store()).suggestTop(String(listId));
  refresh();
}

export async function saveContact(companyId: string, form: FormData) {
  const field = (name: string) =>
    String(form.get(name) ?? "")
      .trim()
      .slice(0, 200) || null;
  const name = field("name");
  if (!name) throw new Error("A contact needs a name");
  await (
    await store()
  ).saveContact(String(companyId), {
    name,
    title: field("title"),
    email: field("email"),
    phone: field("phone"),
  });
  refresh();
}

export async function removeContact(contactId: string) {
  await (await store()).removeContact(String(contactId));
  refresh();
}

export async function saveNotes(companyId: string, text: string) {
  await (
    await store()
  ).saveNotes(String(companyId), String(text).slice(0, 10_000));
  refresh();
}
