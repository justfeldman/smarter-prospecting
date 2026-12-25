import { ColumnChart } from "@/components/ui/column-chart";
import { Panel } from "@/components/ui/panel";
import { StatStrip } from "@/components/ui/stat-strip";
import { Tag } from "@/components/ui/tag";
import {
  formatDate,
  formatMoney,
  formatMultiple,
  formatNumber,
  formatPercent,
} from "@/lib/format";
import { CONFIDENCE_LABELS } from "@/lib/labels";
import { calculateMetrics, latestFinancials } from "@/lib/metrics";
import type { Company, FinancialPeriod } from "@/types";

const yearLabel = (period: FinancialPeriod) => `FY${period.fiscalYear % 100}`;

export function CompanyMetrics({ company }: { company: Company }) {
  const { financials, financialsProvenance: provenance } = company;
  const latest = latestFinancials(financials);
  if (!latest || !provenance) {
    return (
      <Panel title="Company Metrics">
        <p className="px-4 py-6 text-muted">
          No financial figures are known for this company.
        </p>
      </Panel>
    );
  }
  const { current, previous, metrics } = latest;
  const years = financials.map((period, i) => ({
    period,
    metrics: calculateMetrics(period, financials[i - 1]),
  }));

  const rows: [string, string[]][] = [
    ["Revenue", years.map((y) => formatMoney(y.period.revenue))],
    ["EBITDA", years.map((y) => formatMoney(y.period.ebitda))],
    ["EBITDA margin", years.map((y) => formatPercent(y.metrics.ebitdaMargin))],
    ["Total debt", years.map((y) => formatMoney(y.period.totalDebt))],
    ["Debt / EBITDA", years.map((y) => formatMultiple(y.metrics.debtToEbitda))],
    [
      "Interest coverage",
      years.map((y) => formatMultiple(y.metrics.interestCoverage)),
    ],
    ["Cash", years.map((y) => formatMoney(y.period.cash))],
    ["Employees", years.map((y) => formatNumber(y.period.employees))],
  ];

  const growth = metrics.revenueGrowth;

  return (
    <Panel
      title="Company Metrics"
      aside={
        <span className="flex flex-wrap items-center gap-2">
          {provenance.estimated ? (
            <Tag tone="notice">Estimated</Tag>
          ) : (
            <Tag tone="accent">Reported</Tag>
          )}
          {provenance.source}, {formatDate(provenance.retrievedOn)} ·{" "}
          {CONFIDENCE_LABELS[provenance.confidence]}
        </span>
      }
    >
      <StatStrip
        className="grid-cols-2 rounded-none border-x-0 border-t-0 md:grid-cols-4"
        stats={[
          {
            label: "Revenue",
            value: formatMoney(current.revenue),
            detail:
              previous &&
              `${formatPercent(growth, { signed: true })} vs ${yearLabel(previous)}`,
            tone:
              growth === null || growth === 0
                ? "neutral"
                : growth > 0
                  ? "positive"
                  : "negative",
          },
          {
            label: "EBITDA margin",
            value: formatPercent(metrics.ebitdaMargin),
            detail: `${formatMoney(current.ebitda)} EBITDA`,
          },
          {
            label: "Debt / EBITDA",
            value: formatMultiple(metrics.debtToEbitda),
            detail: `${formatMoney(current.totalDebt)} total debt`,
          },
          {
            label: "Interest coverage",
            value: formatMultiple(metrics.interestCoverage),
            detail: "EBITDA / interest",
          },
        ]}
      />
      <div className="grid gap-6 px-4 py-4 sm:grid-cols-2">
        <ColumnChart
          title="Revenue"
          data={financials.map((p) => ({
            label: yearLabel(p),
            value: p.revenue,
            display: formatMoney(p.revenue),
          }))}
        />
        <ColumnChart
          title="EBITDA"
          data={financials.map((p) => ({
            label: yearLabel(p),
            value: p.ebitda,
            display: formatMoney(p.ebitda),
          }))}
        />
      </div>
      <div className="overflow-x-auto border-t border-line">
        <table className="w-full whitespace-nowrap text-right text-xs tabular-nums sm:text-sm">
          <caption className="sr-only">
            Financial history by fiscal year
          </caption>
          <thead className="text-xs text-muted">
            <tr>
              <th className="py-2 pl-4 pr-1 text-left sm:pr-4 font-medium">
                Fiscal year
              </th>
              {financials.map((p) => (
                <th
                  key={p.fiscalYear}
                  className="px-1 py-2 sm:px-2 font-medium last:pr-4"
                >
                  {yearLabel(p)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line border-t border-line">
            {rows.map(([label, values]) => (
              <tr key={label}>
                <th className="py-2 pl-4 pr-1 text-left sm:pr-4 font-normal">
                  {label}
                </th>
                {values.map((value, i) => (
                  <td
                    key={financials[i].fiscalYear}
                    className="px-1 py-2 sm:px-2 last:pr-4 last:font-semibold"
                  >
                    {value}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}
