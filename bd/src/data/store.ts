import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { Database } from "@platform/db.ts";
import { ApiError } from "@platform/errors.ts";
import { type Session, sessionOf } from "@platform/session.ts";
import { ensureSession, platform } from "@platform/setup.ts";
import { Store } from "./app-store";

export type Workspace = { database: Database; session: Session };
const workspaces = new WeakMap<Store, Workspace>();
const open = (workspace: Workspace): Store => {
  const store = new Store(workspace.database, workspace.session);
  workspaces.set(store, workspace);
  return store;
};
/** The database behind a store, for what the store has no words for. */
export const workspaceOf = (store: Store): Workspace => workspaces.get(store)!;

/** Who is asking. Somebody who has to sign in is sent there. */
export async function workspace(): Promise<Workspace> {
  const database = await platform();
  let session: Session;
  try {
    session = await sessionOf(database, await headers());
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) redirect("/sign-in");
    throw error;
  }
  return { database, session };
}

/** The data of whoever is asking. For pages, actions and routes. */
export async function store(): Promise<Store> {
  return open(await workspace());
}

/** The same for work in the background, which nobody is asking for. */
export async function localStore(): Promise<Store> {
  const database = await platform();
  return open({ database, session: await ensureSession(database, false) });
}

/** One for each member, for work in their own mailbox and calendar. */
export async function memberStores(): Promise<Store[]> {
  const database = await platform();
  const { organizationId } = await ensureSession(database, false);
  const { rows } = await database.query<Session>(
    `SELECT user_id AS "userId", organization_id AS "organizationId", role
     FROM organization_members WHERE organization_id = $1 ORDER BY created_at, user_id`,
    [organizationId],
  );
  return rows.map((session) => open({ database, session }));
}
