/** Mirrors backend/src/smarter_backend/contracts.py. */

import type { Confidence } from "@/types";

export type RunStatus =
  "queued" | "collecting" | "analyzing" | "completed" | "failed";

export interface ResearchRunSummary {
  id: string;
  companySlug: string;
  companyName: string;
  isSample: boolean;
  status: RunStatus;
  error: string | null;
  createdAt: string;
  finishedAt: string | null;
  findingCount: number;
}

export type SourceStatus =
  | "pending"
  | "collecting"
  | "collected"
  | "empty"
  | "unavailable"
  | "not_configured"
  | "skipped";

export interface ResearchSource {
  source: string;
  label: string;
  status: SourceStatus;
  detail: string;
}

export interface Evidence {
  id: string;
  kind: "company_website" | "news" | "web" | "filing" | "corporate_record";
  url: string;
  title: string;
  publisher: string;
  /** Null when the source does not state a date. */
  publishedOn: string | null;
  /** When a news index first saw it. Never a publication date. */
  seenOn: string | null;
  retrievedAt: string;
}

export const FINDING_CATEGORIES = [
  "acquisition",
  "ownership",
  "expansion",
  "financing",
  "contract",
  "leadership",
  "results",
  "risk",
  "profile",
] as const;
export type FindingCategory = (typeof FINDING_CATEGORIES)[number];

export interface Finding {
  id: string;
  category: FindingCategory;
  statement: string;
  publishedOn: string | null;
  confidence: Confidence;
  confidenceReason: string;
  /** Our inference about the category, never a reported fact. */
  possibleRelevance: string | null;
  isReasonToCall: boolean;
  evidence: Evidence[];
}

export interface ResearchRun extends ResearchRunSummary {
  analyzer: string | null;
  sources: ResearchSource[];
  evidenceCount: number;
  findings: Finding[];
}

export interface ResearchProvider {
  name: string;
  label: string;
  configured: boolean;
}
