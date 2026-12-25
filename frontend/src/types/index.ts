/**
 * Domain model. This is the contract the backend API will implement.
 * Money is whole US dollars; dates are ISO strings (YYYY-MM-DD).
 */

import type { Ownership } from "./ownership";

export type Confidence = "high" | "medium" | "low";

/** Where a researched fact came from. */
export interface Provenance {
  source: string;
  retrievedOn: string;
  confidence: Confidence;
  /** True when the value was modelled rather than reported by the company. */
  estimated: boolean;
}

export interface FinancialPeriod {
  fiscalYear: number;
  revenue: number;
  ebitda: number;
  totalDebt: number;
  cash: number;
  interestExpense: number;
  employees: number;
}

/**
 * Researched facts about a business. Replaced when research is re-run.
 * Null means not known, and the UI says so.
 */
export interface Company {
  slug: string;
  name: string;
  /** True for the bundled fictional companies. */
  isSample: boolean;
  website: string | null;
  industry: string | null;
  description: string | null;
  headquarters: string | null;
  foundedYear: number | null;
  ownership: string | null;
  primaryBank: string | null;
  phone: string | null;
  /** As stated by a business directory, such as "20 to 49". */
  employeeRange: string | null;
  locations: number | null;
  /** Oldest first. Empty when no financials are known. */
  financials: FinancialPeriod[];
  financialsProvenance: Provenance | null;
}

export const PROSPECT_STAGES = [
  "identified",
  "researching",
  "qualified",
  "outreach",
  "conversation",
  "opportunity",
] as const;
export type ProspectStage = (typeof PROSPECT_STAGES)[number];

/** Our relationship with a company. Owned by users, never by research. */
export interface Prospect {
  company: Company;
  stage: ProspectStage;
  /** Null for sample companies and those added without one. */
  vertical: { slug: string; name: string } | null;
  /** 0 to 100. Null until the company is scored. */
  fitScore: number | null;
  owner: string | null;
  nextStep: string | null;
  likelyNeeds: string[];
  /** Null for the fictional samples, which are never looked up. */
  ownership: Ownership | null;
}

export type SignalType =
  "expansion" | "leadership" | "acquisition" | "financing" | "contract";

/** A dated event that gives a reason to make contact. */
export interface Signal {
  id: string;
  companySlug: string;
  companyName: string;
  type: SignalType;
  headline: string;
  occurredOn: string;
  provenance: Provenance;
}
