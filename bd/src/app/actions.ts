"use server";

import { refresh } from "next/cache";
import { store } from "@/data/store";
import { today } from "@/data/today";
import { startResearch } from "@/features/research/runner";

/** Adds companies to the daily list that Outbound works from. Returns how many were added. */
export async function addToToday(companyIds: string[]): Promise<number> {
  const id = store().createList(today(), new Date(), true);
  return add(id, companyIds);
}

/** Adds companies to a named list, making the list if it is new. */
export async function saveToList(
  listName: string,
  companyIds: string[],
): Promise<number> {
  const name = String(listName).trim().slice(0, 80);
  if (!name) throw new Error("A list needs a name");
  return add(store().createList(name, new Date()), companyIds);
}

function add(listId: number, companyIds: string[]): number {
  const added = store().addToList(listId, companyIds.map(String));
  refresh();
  return added;
}

export async function removeFromList(listId: number, companyId: string) {
  store().removeFromList(Number(listId), String(companyId));
  refresh();
}

export async function deleteList(listId: number) {
  store().deleteList(Number(listId));
  refresh();
}

/** Researches the companies that have not been, or one again. Returns how many are waiting. */
export async function research(
  companyIds: string[],
  again = false,
): Promise<number> {
  const queued = store().queueResearch(companyIds.map(String), again === true);
  startResearch();
  refresh();
  return queued;
}

export async function saveContact(companyId: string, form: FormData) {
  const field = (name: string) =>
    String(form.get(name) ?? "")
      .trim()
      .slice(0, 200) || null;
  const name = field("name");
  if (!name) throw new Error("A contact needs a name");
  store().saveContact(String(companyId), {
    name,
    title: field("title"),
    email: field("email"),
    phone: field("phone"),
  });
  refresh();
}

export async function removeContact(contactId: number) {
  store().removeContact(Number(contactId));
  refresh();
}

export async function saveNotes(companyId: string, text: string) {
  store().saveNotes(String(companyId), String(text).slice(0, 10_000));
  refresh();
}
