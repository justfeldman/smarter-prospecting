/** Mirrors backend/src/smarter_backend/contracts.py. */

import type { ProspectStage } from "@/types";
import type { Ownership } from "./ownership";
import type { Evidence, Finding, FindingCategory } from "./research";

/** An assigned territory. Companies are found within it; it does not own them. */
export interface Vertical {
  slug: string;
  name: string;
  territory: string;
  goal: string;
  idealProspect: string;
  idealMinEmployees: number;
  idealMaxEmployees: number;
  leadCount: number;
  /** Leads left after the default filters. */
  potentialCount: number;
  newThisWeek: number;
  beingWorkedCount: number;
  prospectCount: number;
  researchedCount: number;
  acquisitionCount: number;
  ownershipCount: number;
  /** Prospects that ever reached the stage, even if they have moved since. */
  conversationCount: number;
  opportunityCount: number;
  directoryUpdatedAt: string | null;
}

export type LeadDecision = "being_worked" | "not_a_fit";
export type LeadStatus = "new" | "prospect" | LeadDecision;

export const CLASSIFICATIONS = [
  "target",
  "needs_review",
  "large",
  "non_target",
] as const;
export type Classification = (typeof CLASSIFICATIONS)[number];

export const LEAD_FILTERS = [
  "chains",
  "non_targets",
  "institutions",
  "duplicates",
] as const;
export type LeadFilter = (typeof LEAD_FILTERS)[number];

/** A business found in a public directory. Not a prospect until someone pursues it. */
export interface Lead {
  id: string;
  name: string;
  description: string;
  /** For the largest listed location. Null when not stated. */
  employeeRange: string | null;
  minEmployees: number | null;
  address: string;
  phone: string | null;
  website: string | null;
  locationCount: number;
  isNew: boolean;
  status: LeadStatus;
  companySlug: string | null;
  classification: Classification;
  classificationReason: string;
  /** True when a person set the classification. */
  isManual: boolean;
  /** The filter that hides this lead, if any. Hidden leads are never deleted. */
  hiddenBy: LeadFilter | null;
  isIdealSize: boolean;
  ownership: Ownership;
  /** From news that names the company. */
  trigger: Trigger | null;
}

/** A recent reported development that may be a reason to call. */
export interface Trigger {
  statement: string;
  category: FindingCategory;
  happenedOn: string;
}

/** A company being pursued. */
export interface PursuedCompany {
  slug: string;
  name: string;
  website: string | null;
  ticker: string | null;
  location: string | null;
  industry: string | null;
  phone: string | null;
  employeeRange: string | null;
  verticalSlug: string | null;
  verticalName: string | null;
  stage: ProspectStage;
  researchedAt: string | null;
  trigger: Trigger | null;
  ownership: Ownership;
}

/** How far a news source has been read. Outside that, silence means nothing. */
export interface NewsSource {
  source: string;
  label: string;
  readFrom: string;
  readUntil: string;
  /** True while older news is still being read. */
  isBehind: boolean;
  checkedAt: string;
  error: string | null;
}

export interface CompanyNews {
  name: string;
  /** Null until the company is a prospect. */
  companySlug: string | null;
  findings: Finding[];
  /** Articles that name the company and report nothing we recognise. */
  mentions: Evidence[];
}

export interface News {
  companies: CompanyNews[];
  sources: NewsSource[];
}
