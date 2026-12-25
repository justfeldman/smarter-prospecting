import type { Confidence, ProspectStage, SignalType } from "@/types";

export const STAGE_LABELS: Record<ProspectStage, string> = {
  identified: "Identified",
  researching: "Researching",
  qualified: "Qualified",
  outreach: "Outreach",
  conversation: "Conversation",
  opportunity: "Opportunity",
};

export const SIGNAL_LABELS: Record<SignalType, string> = {
  expansion: "Expansion",
  leadership: "Leadership",
  acquisition: "Acquisition",
  financing: "Financing",
  contract: "Contract",
};

export const CONFIDENCE_LABELS: Record<Confidence, string> = {
  high: "High confidence",
  medium: "Medium confidence",
  low: "Low confidence",
};
