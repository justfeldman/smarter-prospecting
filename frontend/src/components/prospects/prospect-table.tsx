import Link from "next/link";
import { formatMoney, formatPercent } from "@/lib/format";
import { describe } from "@/lib/describe";
import { latestFinancials } from "@/lib/metrics";
import type { Prospect } from "@/types";
import { FitScore } from "./fit-score";
import { StageTag } from "./stage-tag";

const cell = "px-4 py-3 align-top";

/** Makes the whole row clickable through one real link. */
function CompanyLink({ prospect }: { prospect: Prospect }) {
  return (
    <Link
      href={`/prospects/${prospect.company.slug}`}
      className="font-semibold after:absolute after:inset-0 hover:text-accent-strong"
    >
      {prospect.company.name}
    </Link>
  );
}

/** A table on wide screens, stacked rows on phones. */
export function ProspectTable({
  prospects,
  detailed = false,
}: {
  prospects: Prospect[];
  /** Adds revenue, growth and owner. */
  detailed?: boolean;
}) {
  return (
    <>
      <table className="hidden w-full text-left md:table">
        <thead className="border-b border-line text-xs text-muted">
          <tr>
            <th className="px-4 py-2 font-medium">Company</th>
            {detailed && (
              <>
                <th className="px-4 py-2 text-right font-medium">Revenue</th>
                <th className="px-4 py-2 text-right font-medium">Growth</th>
              </>
            )}
            <th className="px-4 py-2 font-medium">Stage</th>
            <th className="px-4 py-2 font-medium">Fit score</th>
            {detailed && (
              <th className="hidden px-4 py-2 font-medium lg:table-cell">
                Owner
              </th>
            )}
            <th className="px-4 py-2 font-medium">Next step</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {prospects.map((prospect) => {
            const { company } = prospect;
            const latest = latestFinancials(company.financials);
            return (
              <tr key={company.slug} className="relative hover:bg-page">
                <td className={cell}>
                  <CompanyLink prospect={prospect} />
                  <div className="text-xs text-muted">{describe(company)}</div>
                </td>
                {detailed && (
                  <>
                    <td className={`${cell} text-right tabular-nums`}>
                      {latest
                        ? formatMoney(latest.current.revenue)
                        : "Not known"}
                      {company.financialsProvenance?.estimated && (
                        <div className="text-xs text-muted">Estimated</div>
                      )}
                    </td>
                    <td className={`${cell} text-right tabular-nums`}>
                      {formatPercent(latest?.metrics.revenueGrowth ?? null, {
                        signed: true,
                      })}
                    </td>
                  </>
                )}
                <td className={cell}>
                  <StageTag stage={prospect.stage} />
                </td>
                <td className={cell}>
                  <FitScore score={prospect.fitScore} />
                </td>
                {detailed && (
                  <td
                    className={`${cell} hidden whitespace-nowrap lg:table-cell`}
                  >
                    {prospect.owner ?? "Unassigned"}
                  </td>
                )}
                <td className={`${cell} text-muted`}>
                  {prospect.nextStep ?? "None set"}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <ul className="divide-y divide-line md:hidden">
        {prospects.map((prospect) => {
          const { company } = prospect;
          const latest = latestFinancials(company.financials);
          return (
            <li key={company.slug} className="relative px-4 py-3.5">
              <div className="flex items-start justify-between gap-3">
                <CompanyLink prospect={prospect} />
                <StageTag stage={prospect.stage} />
              </div>
              <div className="mt-0.5 text-xs text-muted">
                {describe(company)}
              </div>
              <div className="mt-2 flex items-center justify-between gap-3">
                <FitScore score={prospect.fitScore} />
                {detailed && latest && (
                  <span className="text-xs text-muted">
                    {formatMoney(latest.current.revenue)} revenue
                    {company.financialsProvenance?.estimated && " (est.)"}
                  </span>
                )}
              </div>
              <p className="mt-2 text-muted">
                {prospect.nextStep ?? "None set"}
              </p>
            </li>
          );
        })}
      </ul>
    </>
  );
}
