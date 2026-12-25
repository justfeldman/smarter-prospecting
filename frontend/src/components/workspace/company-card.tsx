import { Panel } from "@/components/ui/panel";
import { Tag } from "@/components/ui/tag";
import { formatNumber } from "@/lib/format";
import { latestFinancials } from "@/lib/metrics";
import type { Prospect } from "@/types";

export function CompanyCard({ prospect }: { prospect: Prospect }) {
  const { company } = prospect;
  const employees = latestFinancials(company.financials)?.current.employees;
  const facts = [
    [company.isSample ? "Headquarters" : "Address", company.headquarters],
    [
      "Founded",
      company.foundedYear === null ? null : String(company.foundedYear),
    ],
    ["Ownership", company.ownership],
    [
      "Employees",
      employees === undefined ? company.employeeRange : formatNumber(employees),
    ],
    ["Phone", company.phone],
    [
      "Locations",
      company.locations === null ? null : formatNumber(company.locations),
    ],
    ["Primary bank", company.primaryBank],
    ["Website", company.website],
    ["Prospect owner", prospect.owner],
  ].filter(([, value]) => value !== null);

  return (
    <Panel title="Company Card">
      <p className="px-4 pt-4">
        {company.description ?? "Only basic details are known so far."}
      </p>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 p-4">
        {facts.map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="text-xs text-muted">{label}</dt>
            <dd className="break-words font-medium">{value}</dd>
          </div>
        ))}
      </dl>
      {prospect.likelyNeeds.length > 0 && (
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
      )}
      {prospect.nextStep && (
        <div className="border-t border-line px-4 py-3.5">
          <h3 className="text-xs text-muted">Next step</h3>
          <p className="mt-0.5 font-medium">{prospect.nextStep}</p>
        </div>
      )}
    </Panel>
  );
}
