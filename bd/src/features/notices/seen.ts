import type { Store } from "@/data/app-store";
import { workspaceOf } from "@/data/store";
import { noticesSeenAt, saveNoticesSeen } from "@platform/notices.ts";

/** Until when this member has seen the notices. The preview has its own version of this. */
export function seenAt(saved: Store): Promise<string> {
  const { database, session } = workspaceOf(saved);
  return noticesSeenAt(database, session);
}

export function saveSeen(saved: Store, at: string): Promise<void> {
  const { database, session } = workspaceOf(saved);
  return saveNoticesSeen(database, session, at);
}
