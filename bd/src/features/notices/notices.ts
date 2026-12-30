/** What the Notification Centre shows: everything companies did in return, for the whole team. */
import type { Pipeline } from "../../data/model.ts";
import type { OutreachEvent } from "../news/edition.ts";
import { isTry } from "../outreach/plan.ts";

export type NoticeKind = "talk" | "reply" | "meeting" | "client" | "no";
export const NOTICES: Record<NoticeKind, { says: string; tally: string }> = {
  talk: { says: "talked with us", tally: "Conversations" },
  reply: { says: "replied", tally: "Replies" },
  meeting: { says: "booked a meeting", tally: "Meetings" },
  client: { says: "became a client", tally: "New clients" },
  no: { says: "said no", tally: "Said no" },
};
export const NOTICE_KEYS = Object.keys(NOTICES) as NoticeKind[];

export type Notice = {
  companyId: string;
  company: string;
  at: string;
  kind: NoticeKind;
  text: string;
  /** Who on the team it came to. */
  by: string | null;
};

export type Centre = {
  notices: Notice[];
  /** Newer than this member has seen. */
  unseen: number;
  seenAt: string;
  /** Counts over the last seven days. */
  week: Record<NoticeKind, number>;
  contacted: number;
  answered: number;
  /** They answered and wait for us, longest first. */
  waiting: Notice[];
};

const SAME = 60_000;
const DAY = 86_400_000;
const LATEST = 30;
/** A reply with a later follow-up than this was "not now": nobody waits. */
const SOON = 4;

const isNotice = (kind: OutreachEvent["kind"]): kind is NoticeKind =>
  Object.hasOwn(NOTICES, kind);

/** One notice for each answer, oldest first. An answer that ended in a yes or a no is told once. */
export function noticesOf(events: readonly OutreachEvent[]): Notice[] {
  const notices = events.flatMap(
    ({ companyId, company, at, kind, text, by = null }): Notice[] =>
      isNotice(kind) ? [{ companyId, company, at, kind, text, by }] : [],
  );
  const replies = Map.groupBy(
    notices.filter(({ kind }) => kind === "reply" || kind === "talk"),
    ({ companyId }) => companyId,
  );
  /** Told already by the reply beside it, or not worth telling. */
  const told = new Set<Notice>();
  const endings = new Map<Notice, NoticeKind>();
  for (const notice of notices) {
    const { companyId, at, kind } = notice;
    if (kind !== "client" && kind !== "no") continue;
    // Both are logged in one go, in either order.
    const reply = replies
      .get(companyId)
      ?.find((other) => Math.abs(Date.parse(other.at) - Date.parse(at)) < SAME);
    if (reply) {
      told.add(notice);
      endings.set(reply, kind);
    } // Without words from them, a "no" is one of us ruling them out.
    else if (kind === "no") told.add(notice);
  }
  return notices
    .filter((notice) => !told.has(notice))
    .map((notice) => ({
      ...notice,
      kind: endings.get(notice) ?? notice.kind,
    }));
}

export function centreOf(
  events: readonly OutreachEvent[],
  pipelines: Record<string, Pipeline>,
  seenAt: string,
  now: string,
): Centre {
  const all = noticesOf(events);
  const since = Date.parse(now) - 7 * DAY;
  const week = { talk: 0, reply: 0, meeting: 0, client: 0, no: 0 };
  for (const { at, kind } of all) if (Date.parse(at) >= since) week[kind]++;
  const contacted = new Set(
    events.filter(({ kind }) => isTry(kind)).map(({ companyId }) => companyId),
  );
  const answered = new Set(all.map(({ companyId }) => companyId));
  const soon = new Date(Date.parse(now) + SOON * DAY).toISOString();
  const last = new Map(all.map((notice) => [notice.companyId, notice]));
  return {
    notices: all.toReversed().slice(0, LATEST),
    unseen: all.filter(({ at }) => at > seenAt).length,
    seenAt,
    week,
    contacted: contacted.size,
    answered: [...contacted].filter((id) => answered.has(id)).length,
    waiting: [...last.values()]
      .filter(({ companyId, kind }) => {
        const pipeline = pipelines[companyId];
        return (
          (kind === "reply" || kind === "talk") &&
          pipeline?.stage === "replied" &&
          pipeline.last === kind &&
          (!pipeline.followUp || pipeline.followUp <= soon.slice(0, 10))
        );
      })
      .sort((a, b) => (a.at < b.at ? -1 : 1)),
  };
}
