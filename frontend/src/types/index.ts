/**
 * Domain model. This is the contract the backend API will implement.
 * Money is whole US dollars; dates are ISO strings (YYYY-MM-DD).
 */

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

/** Researched facts about a business. Replaced when research is re-run. */
export interface Company {
  slug: string;
  name: string;
  industry: string;
  description: string;
  headquarters: string;
  foundedYear: number;
  ownership: string;
  website: string;
  primaryBank: string;
  locations: number;
  /** Oldest first. At least one period. */
  financials: FinancialPeriod[];
  financialsProvenance: Provenance;
}

export const PROSPECT_STAGES = [
  "identified",
  "researching",
  "qualified",
  "outreach",
  "engaged",
] as const;
export type ProspectStage = (typeof PROSPECT_STAGES)[number];

/** Our relationship with a company. Owned by users, never by research. */
export interface Prospect {
  company: Company;
  stage: ProspectStage;
  /** 0 to 100. */
  fitScore: number;
  owner: string;
  nextStep: string;
  likelyNeeds: string[];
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

export interface DashboardSummary {
  /** The date all relative figures are measured from. */
  asOf: string;
  prospectCount: number;
  highFitCount: number;
  qualifiedOrLaterCount: number;
  signalsLast7Days: number;
  stageCounts: Record<ProspectStage, number>;
  priorityProspects: Prospect[];
  recentSignals: Signal[];
}
