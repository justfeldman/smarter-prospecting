import Link from "next/link";
import type { Company } from "@/lib/company";
import { INDUSTRIES, SIZES } from "@/lib/industries";
import { RemoveButton } from "./company-actions";
import { Panel } from "./ui";

/** Companies as rows, each opening its shared record. */
export function CompanyTable({
  companies,
  listId,
}: {
  companies: Company[];
  listId?: number;
}) {
  return (
    <Panel>
      <ul className="divide-y divide-line">
        {companies.map((company) => (
          <li key={company.id} className="flex items-center gap-3 px-4 py-2.5">
            <div className="grid min-w-0 flex-1 gap-x-4 md:grid-cols-[2fr_2fr_1fr]">
              <Link
                href={`/companies/${company.id}`}
                className="font-medium hover:underline"
              >
                {company.name}
              </Link>
              <span className="text-muted">
                {INDUSTRIES[company.industry].label}
                {company.size !== "unknown" &&
                  `, ${SIZES[company.size].label} staff`}
              </span>
              <span className="tabular-nums text-muted">
                {company.phone ?? "No phone listed"}
              </span>
            </div>
            {listId !== undefined && (
              <RemoveButton
                listId={listId}
                companyId={company.id}
                name={company.name}
              />
            )}
          </li>
        ))}
      </ul>
    </Panel>
  );
}
