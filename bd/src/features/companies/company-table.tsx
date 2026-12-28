import Link from "next/link";
import { Panel } from "@/components/ui";
import type { Company, RecordSummary } from "@/data/model";
import { INDUSTRIES, SIZES } from "@/lib/industries";
import { RemoveButton } from "./company-actions";

/** Companies as rows, each opening its shared record. */
export function CompanyTable({
  companies,
  summaries,
  listId,
}: {
  companies: Company[];
  summaries: Record<string, RecordSummary>;
  listId?: number;
}) {
  return (
    <Panel>
      <ul className="divide-y divide-line">
        {companies.map((company) => (
          <li key={company.id} className="flex items-center gap-3 px-4 py-2.5">
            <div className="grid min-w-0 flex-1 gap-x-4 md:grid-cols-[2fr_2fr_2fr]">
              <div>
                <Link
                  href={`/companies/${company.id}`}
                  className="font-medium hover:underline"
                >
                  {company.name}
                </Link>
                <p className="tabular-nums text-muted">
                  {company.phone ?? "No phone listed"}
                </p>
              </div>
              <p className="text-muted">
                {INDUSTRIES[company.industry].label}
                {company.size !== "unknown" &&
                  `, ${SIZES[company.size].label} staff`}
              </p>
              <Known summary={summaries[company.id]} />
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

const STATUS = {
  queued: "Reading their website",
  done: "Researched, no contact named",
  unavailable: "Website could not be read",
};

function Known({ summary }: { summary?: RecordSummary }) {
  if (!summary) return <p className="text-muted">Not researched</p>;
  const { lead, status, signals } = summary;
  return (
    <div className="min-w-0">
      <p className={lead ? "" : "text-muted"}>
        {lead
          ? `${lead.name}${lead.title ? `, ${lead.title}` : ""}`
          : status && STATUS[status]}
      </p>
      {signals.length > 0 && (
        <p className="text-xs text-muted">{signals.join(" · ")}</p>
      )}
    </div>
  );
}
