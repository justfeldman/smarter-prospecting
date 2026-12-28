import { headers } from "next/headers";
import { sessionOf } from "@platform/session.ts";
import { ensureSession, platform } from "@platform/setup.ts";
import { Store } from "./app-store";

/** The data of whoever is asking. For pages, actions and routes. */
export async function store(): Promise<Store> {
  const database = await platform();
  return new Store(database, await sessionOf(database, await headers()));
}

/** The same for work in the background, which nobody is asking for. */
export async function localStore(): Promise<Store> {
  const database = await platform();
  return new Store(database, await ensureSession(database, false));
}
