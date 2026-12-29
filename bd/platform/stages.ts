/** The statuses on a company card, and what the database calls them. */
import type { Stage } from "../src/data/model.ts";

export const statusOf = (stage: Stage): string =>
  stage === "notFit" ? "not_a_fit" : stage === "client" ? "won" : stage;

const STAGES: Record<string, Stage> = {
  research: "research",
  qualified: "qualified",
  contact: "contact",
  ready: "ready",
  contacted: "contacted",
  not_a_fit: "notFit",
  replied: "replied",
  meeting: "meeting",
  // The status of an open client relationship.
  active: "client",
};

/** Null for a prospect that nobody has judged. */
export const stageOf = (status: string): Stage | null => STAGES[status] ?? null;
