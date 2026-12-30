/** What to do next on the phone, one company at a time: whoever waits for us first, then new people. */
import type {
  Company,
  FitSummary,
  LinkedInMessage,
  Pipeline,
} from "../../data/model.ts";
import { CHAIN } from "../../lib/segments.ts";
import type { Notice } from "../notices/notices.ts";
import { isDue, MAX_TRIES } from "../outreach/plan.ts";

export const TASKS = {
  reply: "They replied",
  message: "They accepted, write to them",
  accepted: "Did they accept?",
  invite: "Send an invitation",
  follow: "Follow up",
  call: "Call",
} as const;
export type Task = keyof typeof TASKS;
export type Todo = { companyId: string; task: Task; why: string };

const NEW_CALLS = 10;

const byDate =
  (pipelines: Record<string, Pipeline>) => (a: string, b: string) =>
    (pipelines[a]?.followUp ?? "").localeCompare(pipelines[b]?.followUp ?? "");

export function todosOf({
  waiting,
  messages,
  pipelines,
  daily,
  ready,
  companies,
  fits,
  refused,
  hasName,
  isOpen: isAwake,
  today,
}: {
  /** Companies that answered and wait for us, longest first. */
  waiting: readonly Notice[];
  messages: Record<string, LinkedInMessage>;
  pipelines: Record<string, Pipeline>;
  /** Today's list. When there is none, the best fit of `companies` stands in. */
  daily: readonly Company[];
  /** Prospects somebody marked as ready to contact. */
  ready: readonly Company[];
  companies: readonly Company[];
  fits: Record<string, FitSummary>;
  refused: (companyId: string) => boolean;
  /** Whether we know somebody there to ask for. */
  hasName: (companyId: string) => boolean;
  /** Whether it is working hours there. */
  isOpen: (company: Company) => boolean;
  today: string;
}): Todo[] {
  const seen = new Set<string>();
  const todos: Todo[] = [];
  const add = (companyId: string, task: Task, why: string) => {
    if (seen.has(companyId)) return;
    seen.add(companyId);
    todos.push({ companyId, task, why });
  };
  for (const { companyId, text, at } of waiting)
    add(companyId, "reply", `${at.slice(0, 10)}: ${text || "They answered."}`);

  const due = Object.keys(pipelines)
    .filter((id) => isDue(pipelines[id], today))
    .toSorted(byDate(pipelines));
  const on = (status: LinkedInMessage["status"]) =>
    Object.keys(messages)
      .filter((id) => messages[id].status === status)
      .toSorted((a, b) => messages[a].at.localeCompare(messages[b].at));
  // Once they answered or said no, LinkedIn is not the next step any more.
  const isOpen = (id: string) =>
    [
      undefined,
      "contacted",
      "research",
      "qualified",
      "contact",
      "ready",
    ].includes(pipelines[id]?.stage);
  for (const id of on("accepted").filter(isOpen)) add(id, "message", "");
  for (const id of due)
    if (messages[id]?.status === "sent" && isOpen(id))
      add(id, "accepted", `Invitation sent ${messages[id].at.slice(0, 10)}.`);
  for (const id of due) {
    const { tries, stage, followUp } = pipelines[id];
    if (stage === "contacted" && tries >= MAX_TRIES) continue;
    add(
      id,
      "follow",
      followUp === today ? "Planned for today." : `Planned for ${followUp}.`,
    );
  }
  for (const id of on("approved").filter(isOpen)) add(id, "invite", "");

  const isNew = ({ id, phone }: Company) =>
    !!phone &&
    !messages[id] &&
    !refused(id) &&
    !pipelines[id]?.last &&
    !["contacted", "replied", "meeting", "client", "notFit"].includes(
      pipelines[id]?.stage ?? "",
    );
  const best = daily.length
    ? daily
    : companies
        .filter(
          ({ id, segment, locations }) =>
            fits[id]?.priority === "high" &&
            segment !== "agency" &&
            locations < CHAIN,
        )
        .toSorted(
          (a, b) =>
            Number(hasName(b.id)) - Number(hasName(a.id)) ||
            fits[b.id].score! - fits[a.id].score!,
        );
  for (const { id } of ready
    .filter(isNew)
    .toSorted(
      (a, b) =>
        Number(isAwake(b)) - Number(isAwake(a)) ||
        (fits[b.id]?.score ?? 0) - (fits[a.id]?.score ?? 0),
    )
    .slice(0, NEW_CALLS))
    add(id, "call", "You put them in the pipeline.");
  for (const { id } of best
    .filter(isNew)
    .toSorted((a, b) => Number(isAwake(b)) - Number(isAwake(a)))
    .slice(0, NEW_CALLS))
    add(
      id,
      "call",
      daily.length ? "On today’s list." : "One of the best fits.",
    );
  return todos;
}
