/** The one status each prospect has on the pipeline, and the one thing to do next. */
import type {
  Company,
  LinkedInMessage,
  Pipeline,
  RecordSummary,
} from "../../data/model.ts";
import { MAX_TRIES } from "../outreach/plan.ts";

export const STEPS = {
  research: { label: "To research", note: "Nobody to ask for yet" },
  ready: { label: "Ready to contact", note: "You know who and how" },
  draft: { label: "Approve message", note: "Written, waiting for you" },
  contacted: { label: "Contacted", note: "Waiting for an answer" },
  talking: { label: "In conversation", note: "They answered or talked" },
  meeting: { label: "Meeting booked", note: "A time is agreed" },
  won: { label: "Client", note: "They buy from us" },
  closed: { label: "Not a fit", note: "Ruled out or said no" },
} as const;
export type Step = keyof typeof STEPS;
export const STEP_KEYS = Object.keys(STEPS) as Step[];
export const isStep = (value: unknown): value is Step =>
  typeof value === "string" && Object.hasOwn(STEPS, value);

export function stepOf(
  company: Pick<Company, "phone" | "email">,
  pipeline: Pipeline | null | undefined,
  summary: Pick<RecordSummary, "hasDecisionMaker"> | undefined,
  message: Pick<LinkedInMessage, "status"> | null | undefined,
): Step {
  switch (pipeline?.stage) {
    case "client":
      return "won";
    case "notFit":
      return "closed";
    case "meeting":
      return "meeting";
    case "replied":
      return "talking";
    case "contacted":
      return pipeline.last === "talk" ? "talking" : "contacted";
  }
  if (message?.status === "draft") return "draft";
  if (pipeline?.stage === "ready" || message?.status === "approved")
    return "ready";
  // Somebody said that something is still unclear.
  if (pipeline?.stage === "research") return "research";
  return summary?.hasDecisionMaker && (company.phone || company.email)
    ? "ready"
    : "research";
}

export function nextActionOf(step: Step, pipeline?: Pipeline | null): string {
  switch (step) {
    case "research":
      return "Find out who decides";
    case "ready":
      return "Reach out";
    case "draft":
      return "Read the message and approve it";
    case "contacted":
      return (pipeline?.tries ?? 0) >= MAX_TRIES
        ? "Leave them alone for a while"
        : "Follow up";
    case "talking":
      return "Offer a time to meet";
    case "meeting":
      return "Write down how the meeting went";
    case "won":
      return "Stay in touch";
    case "closed":
      return "Nothing to do";
  }
}
