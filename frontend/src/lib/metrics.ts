import type { FinancialPeriod } from "@/types";

export interface CompanyMetrics {
  revenueGrowth: number | null;
  ebitdaMargin: number | null;
  /** Null when EBITDA is zero or negative, where the ratio has no meaning. */
  debtToEbitda: number | null;
  /** EBITDA / interest expense. Null when there is no interest. */
  interestCoverage: number | null;
}

function divide(numerator: number, denominator: number) {
  return denominator > 0 ? numerator / denominator : null;
}

export function calculateMetrics(
  current: FinancialPeriod,
  previous?: FinancialPeriod,
): CompanyMetrics {
  return {
    revenueGrowth: previous
      ? divide(current.revenue - previous.revenue, previous.revenue)
      : null,
    ebitdaMargin: divide(current.ebitda, current.revenue),
    debtToEbitda: divide(current.totalDebt, current.ebitda),
    interestCoverage: divide(current.ebitda, current.interestExpense),
  };
}

/** The most recent fiscal year with its ratios. Expects oldest first. */
export function latestFinancials(financials: FinancialPeriod[]) {
  const current = financials.at(-1);
  if (!current) throw new Error("A company needs at least one fiscal year");
  const previous = financials.at(-2);
  return { current, previous, metrics: calculateMetrics(current, previous) };
}
