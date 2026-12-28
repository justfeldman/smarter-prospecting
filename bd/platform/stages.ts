/** The six statuses on a company card, and what the database calls them. */
import type { Stage } from "../src/data/model.ts";

export const statusOf = (stage: Stage): string =>
  stage === "notFit" ? "not_a_fit" : stage;

const STAGES: Record<string, Stage> = {
  research: "research",
  qualified: "qualified",
  contact: "contact",
  ready: "ready",
  contacted: "contacted",
  not_a_fit: "notFit",
  // The card has no button for these two yet. Both mean that you have been in touch.
  replied: "contacted",
  meeting: "contacted",
};

/** Null for a prospect that nobody has judged. */
export const stageOf = (status: string): Stage | null => STAGES[status] ?? null;
