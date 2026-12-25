import { Panel } from "@/components/ui/panel";
import { Tag } from "@/components/ui/tag";
import { formatNumber } from "@/lib/format";
import { latestFinancials } from "@/lib/metrics";
import type { Prospect } from "@/types";

export function CompanyCard({ prospect }: { prospect: Prospect }) {
  const { company } = prospect;
  const { current } = latestFinancials(company.financials);
  const facts = [
    ["Headquarters", company.headquarters],
    ["Founded", String(company.foundedYear)],
    ["Ownership", company.ownership],
    ["Employees", formatNumber(current.employees)],
    ["Locations", formatNumber(company.locations)],
    ["Primary bank", company.primaryBank],
    ["Website", company.website],
    ["Prospect owner", prospect.owner],
  ];

  return (
    <Panel title="Company Card">
      <p className="px-4 pt-4">{company.description}</p>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 p-4">
        {facts.map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="text-xs text-muted">{label}</dt>
            <dd className="break-words font-medium">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="border-t border-line px-4 py-3.5">
        <h3 className="text-xs text-muted">Likely needs</h3>
        <ul className="mt-1.5 flex flex-wrap gap-1.5">
          {prospect.likelyNeeds.map((need) => (
            <li key={need}>
              <Tag>{need}</Tag>
            </li>
          ))}
        </ul>
      </div>
      <div className="border-t border-line px-4 py-3.5">
        <h3 className="text-xs text-muted">Next step</h3>
        <p className="mt-0.5 font-medium">{prospect.nextStep}</p>
      </div>
    </Panel>
  );
}
