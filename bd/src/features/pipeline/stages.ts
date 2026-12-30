import type { Stage } from "../../data/model.ts";

/** Where a company stands with us, in the order work moves. */
export const STAGES: Record<Stage, { label: string; next: string }> = {
  research: { label: "Research further", next: "Something is still unclear" },
  qualified: { label: "Qualified", next: "Worth pursuing" },
  contact: { label: "Contact identified", next: "You know who decides" },
  ready: { label: "Ready to contact", next: "The pitch can go out" },
  contacted: { label: "Contacted", next: "You have reached out" },
  replied: { label: "In conversation", next: "They are interested" },
  meeting: { label: "Meeting booked", next: "A time is agreed" },
  client: { label: "Client", next: "They buy from us" },
  notFit: { label: "Not a fit", next: "Ruled out" },
};
/** Set by logging outreach, so that the card also knows when and how. */
export const LOGGED: Stage[] = ["contacted", "replied", "meeting"];
export const STAGE_KEYS = Object.keys(STAGES) as Stage[];
