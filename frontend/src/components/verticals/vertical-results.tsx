import { formatNumber } from "@/lib/format";
import type { Vertical } from "@/types/verticals";

const STEPS = [
  ["Prospects", "prospectCount"],
  ["Researched", "researchedCount"],
  ["Conversations", "conversationCount"],
  ["Opportunities", "opportunityCount"],
] as const;

/** Which vertical is producing conversations. */
export function VerticalResults({ verticals }: { verticals: Vertical[] }) {
  return (
    <>
      <table className="hidden w-full text-right tabular-nums md:table">
        <thead className="border-b border-line text-xs text-muted">
          <tr>
            <th className="px-4 py-2 text-left font-medium">Vertical</th>
            {STEPS.map(([label]) => (
              <th key={label} className="px-4 py-2 font-medium">
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {verticals.map((vertical) => (
            <tr key={vertical.slug}>
              <th className="px-4 py-2.5 text-left font-medium">
                {vertical.name}
              </th>
              {STEPS.map(([label, key]) => (
                <td key={label} className="px-4 py-2.5">
                  {formatNumber(vertical[key])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="divide-y divide-line md:hidden">
        {verticals.map((vertical) => (
          <li key={vertical.slug} className="px-4 py-3">
            <h3 className="font-medium">{vertical.name}</h3>
            <dl className="mt-1 grid grid-cols-2 gap-x-6 gap-y-1 text-xs">
              {STEPS.map(([label, key]) => (
                <div key={label} className="flex justify-between">
                  <dt className="text-muted">{label}</dt>
                  <dd className="font-semibold tabular-nums">
                    {formatNumber(vertical[key])}
                  </dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ul>
    </>
  );
}
