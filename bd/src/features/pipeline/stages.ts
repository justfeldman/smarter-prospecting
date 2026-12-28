import type { Stage } from "../../data/model.ts";

/** Where a company stands with us, in the order work moves. */
export const STAGES: Record<Stage, { label: string; next: string }> = {
  research: { label: "Research further", next: "Something is still unclear" },
  qualified: { label: "Qualified", next: "Worth pursuing" },
  contact: { label: "Contact identified", next: "You know who decides" },
  ready: { label: "Ready for outreach", next: "The pitch can go out" },
  contacted: { label: "Contacted", next: "You have reached out" },
  notFit: { label: "Not a fit", next: "Ruled out" },
};
export const STAGE_KEYS = Object.keys(STAGES) as Stage[];
