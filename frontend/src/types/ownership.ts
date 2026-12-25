/** Mirrors the ownership models in backend/src/smarter_backend/contracts.py. */

import type { Confidence } from ".";
import type { ResearchSource } from "./research";

export const OWNERSHIPS = ["independent", "part_of_group", "unknown"] as const;
export type OwnershipStatus = (typeof OWNERSHIPS)[number];

/** The published words behind an answer, or a clue behind an unknown. */
export interface OwnershipEvidence {
  url: string;
  title: string;
  publisher: string;
  publishedOn: string | null;
  retrievedAt: string;
  quote: string;
}

/** Who owns a company. Separate from whether it is a good prospect. */
export interface Ownership {
  ownership: OwnershipStatus;
  parentName: string | null;
  /** True when a person decided. The checked fields still say what the sources gave. */
  isManual: boolean;
  note: string | null;
  decidedAt: string | null;
  /** Null until a check has finished. */
  checkedAt: string | null;
  checkedOwnership: OwnershipStatus | null;
  checkedParentName: string | null;
  confidence: Confidence | null;
  reason: string | null;
  evidence: OwnershipEvidence[];
  sources: ResearchSource[];
  isChecking: boolean;
  error: string | null;
}

export interface OwnershipCorrection {
  /** Null returns the company to what the sources say. */
  ownership: OwnershipStatus | null;
  parentName?: string;
  note?: string;
}
