import Link from "next/link";
import { Searchable } from "@/components/searchable";
import { Panel } from "@/components/ui";
import {
  type Company,
  type FitSummary,
  type RecordSummary,
  TOP_TARGET,
} from "@/data/model";
import { FitBadge } from "@/features/fit/fit-badge";
import { compareFit } from "@/features/fit/score";
import { TopToggle } from "@/features/fit/top-buttons";
import { COUNTRIES } from "@/lib/countries";
import { SEGMENTS } from "@/lib/segments";
import { RemoveButton } from "./company-actions";

/** Companies as rows, best fit first, each opening its shared record. */
export function CompanyTable({
  companies,
  summaries,
  fits,
  listId,
  top,
  hasSearch,
}: {
  companies: Company[];
  summaries: Record<string, RecordSummary>;
  fits: Record<string, FitSummary>;
  listId?: string;
  /** Given on Outbound, where the best are chosen. They are shown first. */
  top?: string[];
  hasSearch?: boolean;
}) {
  const chosen = new Set(top);
  const ranked = companies.toSorted(
    (a, b) =>
      Number(chosen.has(b.id)) - Number(chosen.has(a.id)) ||
      compareFit(fits[a.id], fits[b.id]),
  );
  const rowOf = (company: Company) => (
    <div className="flex items-center gap-3 px-4 py-2.5">
      {top && listId !== undefined && (
        <TopToggle
          listId={listId}
          companyId={company.id}
          name={company.name}
          isTop={chosen.has(company.id)}
          blocked={
            summaries[company.id]?.refusesEmail
              ? "Their site refuses marketing email"
              : top.length >= TOP_TARGET
                ? `The top ${TOP_TARGET} is full`
                : null
          }
        />
      )}
      <div className="grid min-w-0 flex-1 items-center gap-x-4 gap-y-1 md:grid-cols-[2fr_6rem_2fr_2fr]">
        <div className="min-w-0">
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
        <p>
          <FitBadge fit={fits[company.id]} />
        </p>
        <p className="text-muted">{describe(company)}</p>
        <Known summary={summaries[company.id]} />
      </div>
      {listId !== undefined && (
        <RemoveButton
          listId={listId}
          companyId={company.id}
          name={company.name}
        />
      )}
    </div>
  );
  if (hasSearch)
    return (
      <Searchable
        label="Search name, town, type or person"
        rows={ranked.map((company) => ({
          key: company.id,
          text: [
            company.name,
            describe(company),
            COUNTRIES[company.country].label,
            company.phone,
            summaries[company.id]?.lead?.name,
          ].join(" "),
          row: rowOf(company),
        }))}
      />
    );
  return (
    <Panel>
      <ul className="divide-y divide-line">
        {ranked.map((company) => (
          <li key={company.id}>{rowOf(company)}</li>
        ))}
      </ul>
    </Panel>
  );
}

/** "Med spas and aesthetics, Halifax, NS, 3 locations" */
export function describe(company: Company): string {
  return [
    SEGMENTS[company.segment].label,
    company.city,
    company.province,
    company.locations > 1 && `${company.locations} locations`,
  ]
    .filter(Boolean)
    .join(", ");
}

const STATUS = {
  queued: "Reading their website",
  done: "Researched, no contact named",
  unavailable: "Website could not be read",
};

function Known({ summary }: { summary?: RecordSummary }) {
  if (!summary) return <p className="text-muted">Not researched</p>;
  const { lead, status, refusesEmail } = summary;
  return (
    <div className="min-w-0">
      <p className={lead ? "" : "text-muted"}>
        {lead
          ? `${lead.name}${lead.title ? `, ${lead.title}` : ""}`
          : status && STATUS[status]}
      </p>
      {refusesEmail && <p className="text-xs text-notice">Refuses email</p>}
    </div>
  );
}
