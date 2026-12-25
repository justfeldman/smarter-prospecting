import type {
  FindingCategory,
  RunStatus,
  SourceStatus,
} from "@/types/research";

export const RUN_STATUS_LABELS: Record<RunStatus, string> = {
  queued: "Queued",
  collecting: "Collecting sources",
  analyzing: "Analyzing",
  completed: "Completed",
  failed: "Failed",
};

export const SOURCE_STATUS_LABELS: Record<SourceStatus, string> = {
  pending: "Waiting",
  collecting: "Collecting",
  collected: "Collected",
  empty: "Nothing found",
  unavailable: "Unavailable",
  not_configured: "Not connected",
  skipped: "Skipped",
};

export const CATEGORY_LABELS: Record<FindingCategory, string> = {
  acquisition: "Acquisitions and disposals",
  ownership: "Ownership changes",
  expansion: "Expansion",
  financing: "Financing",
  contract: "Contracts and partnerships",
  leadership: "Leadership",
  results: "Results",
  risk: "Risks",
  profile: "Company description",
};

export function findingCountLabel(count: number) {
  return `${count} ${count === 1 ? "finding" : "findings"}`;
}

export function isActive(status: RunStatus) {
  return status !== "completed" && status !== "failed";
}
