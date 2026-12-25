import assert from "node:assert/strict";
import { test } from "node:test";
import { calculateMetrics, latestFinancials } from "./metrics.ts";

const previous = {
  fiscalYear: 2025,
  revenue: 80,
  ebitda: 8,
  totalDebt: 30,
  cash: 5,
  interestExpense: 2,
  employees: 8,
};
const current = { ...previous, fiscalYear: 2026, revenue: 100, ebitda: 10 };

test("calculates ratios from the current and previous year", () => {
  assert.deepEqual(calculateMetrics(current, previous), {
    revenueGrowth: 0.25,
    ebitdaMargin: 0.1,
    debtToEbitda: 3,
    interestCoverage: 5,
  });
});

test("returns null where a ratio has no meaning", () => {
  const metrics = calculateMetrics({
    ...current,
    ebitda: -4,
    interestExpense: 0,
  });
  assert.equal(metrics.revenueGrowth, null);
  assert.equal(metrics.debtToEbitda, null);
  assert.equal(metrics.interestCoverage, null);
  assert.equal(metrics.ebitdaMargin, -0.04);
});

test("uses the last period as the latest year", () => {
  assert.equal(latestFinancials([previous, current])?.current.fiscalYear, 2026);
  assert.equal(latestFinancials([]), null);
});
