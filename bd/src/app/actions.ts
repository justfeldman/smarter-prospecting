"use server";

import { refresh } from "next/cache";
import { store } from "@/lib/store";
import { today } from "@/lib/today";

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
