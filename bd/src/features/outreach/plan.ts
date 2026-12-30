import type { OutreachKind, Pipeline, Stage } from "../../data/model.ts";

export const OUTREACH: Record<OutreachKind, { button: string; done: string }> =
  {
    email: { button: "Emailed", done: "Emailed" },
    call: { button: "Called", done: "Called" },
    visit: { button: "Visited", done: "Visited" },
    dm: { button: "Sent a DM", done: "Messaged on Instagram" },
    linkedin: { button: "Sent on LinkedIn", done: "Messaged on LinkedIn" },
    talk: { button: "We talked", done: "Talked with them" },
    reply: { button: "They replied", done: "They replied" },
    meeting: { button: "Meeting booked", done: "Meeting booked" },
  };
export const OUTREACH_KEYS = Object.keys(OUTREACH) as OutreachKind[];

/** Whether we did this, and not they. */
export const isTry = (kind: OutreachKind | "client" | "no"): boolean =>
  ["email", "call", "visit", "dm", "linkedin"].includes(kind);

/** Whether they did something in return. A conversation is not a written reply, so the two are counted apart. */
export const isAnswer = (kind: OutreachKind | "client" | "no"): boolean =>
  ["talk", "reply", "meeting"].includes(kind);

/** Days to wait after the first, second and third try without an answer. */
const WAITS = [3, 4, 7];
/** After this many tries we leave them alone. */
export const MAX_TRIES = WAITS.length + 1;

/** The working day to come back to them, or null when there is nothing to come back for. */
export function nextFollowUp(
  kind: OutreachKind,
  triesBefore: number,
  today: string,
): string | null {
  const wait =
    kind === "reply" || kind === "talk"
      ? 1
      : kind === "meeting"
        ? null
        : WAITS[triesBefore];
  if (!wait) return null;
  const date = new Date(`${today}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + wait);
  while ([0, 6].includes(date.getUTCDay()))
    date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

/**
 * The status after something happened. A booked meeting is not undone by another email. Talking alone is not interest:
 * whoever logs it says so by choosing the status.
 */
export const stageAfter = (kind: OutreachKind, before?: Stage | null): Stage =>
  before === "client"
    ? "client"
    : kind === "reply" || (kind === "talk" && before === "replied")
      ? "replied"
      : kind === "meeting" || before === "meeting"
        ? "meeting"
        : "contacted";

export type Touches = { tries: number; last: OutreachKind | null };
export const NO_TOUCHES: Touches = { tries: 0, last: null };

/** Tries since they last answered, from the oldest to the newest. */
export const countTouch = (
  { tries }: Touches,
  kind: OutreachKind,
): Touches => ({
  tries: isTry(kind) ? tries + 1 : 0,
  last: kind,
});

/** What a pin on the map says: the latest step with this company. */
export type PinKind =
  | "none"
  | "emailed"
  | "called"
  | "visited"
  | "messaged"
  | "replied"
  | "meeting"
  | "client"
  | "closed";
export const PINS: Record<PinKind, { label: string; color: string }> = {
  none: { label: "Not contacted", color: "#8a9a96" },
  emailed: { label: "Emailed", color: "#1f6fd1" },
  called: { label: "Called", color: "#c25a00" },
  visited: { label: "Visited", color: "#0b7285" },
  messaged: { label: "Sent a message", color: "#b3246b" },
  replied: { label: "In conversation", color: "#7b3fc4" },
  meeting: { label: "Meeting booked", color: "#1c7a3e" },
  client: { label: "Client", color: "#8a6500" },
  closed: { label: "Not a fit", color: "#2b3533" },
};
export const PIN_KEYS = Object.keys(PINS) as PinKind[];

export function pinOf(pipeline?: Pipeline | null): PinKind {
  switch (pipeline?.stage) {
    case "contacted":
      return pipeline.last === "call"
        ? "called"
        : pipeline.last === "visit"
          ? "visited"
          : pipeline.last === "talk"
            ? "replied"
            : pipeline.last === "dm" || pipeline.last === "linkedin"
              ? "messaged"
              : "emailed";
    case "replied":
      return "replied";
    case "meeting":
      return "meeting";
    case "client":
      return "client";
    case "notFit":
      return "closed";
    default:
      return "none";
  }
}

export const isDue = (pipeline: Pipeline | undefined, today: string) =>
  !!pipeline?.followUp &&
  pipeline.stage !== "notFit" &&
  pipeline.followUp <= today;
