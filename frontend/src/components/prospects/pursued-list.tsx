import Link from "next/link";
import { formatDate } from "@/lib/format";
import { CATEGORY_LABELS } from "@/lib/research";
import type { PursuedCompany } from "@/types/verticals";
import { StageTag } from "./stage-tag";

function facts(company: PursuedCompany) {
  return [
    company.verticalName,
    company.employeeRange && `${company.employeeRange} employees`,
    company.location,
  ]
    .filter(Boolean)
    .join(" · ");
}

export function PursuedList({
  companies,
  empty,
}: {
  companies: PursuedCompany[];
  empty: string;
}) {
  if (companies.length === 0) {
    return <p className="px-4 py-6 text-muted">{empty}</p>;
  }
  return (
    <ul className="divide-y divide-line">
      {companies.map((company) => (
        <li key={company.slug} className="relative px-4 py-3 hover:bg-page">
          <div className="flex items-start justify-between gap-3">
            <Link
              href={`/prospects/${company.slug}${company.trigger ? "/research" : ""}`}
              className="min-w-0 break-words font-semibold after:absolute after:inset-0 hover:text-accent-strong"
            >
              {company.name}
            </Link>
            <StageTag stage={company.stage} />
          </div>
          <p className="text-xs text-muted">
            {facts(company) || "No details yet"}
          </p>
          {company.trigger ? (
            <p className="mt-1.5 break-words">
              {company.trigger.statement}
              <span className="mt-0.5 block text-xs text-muted">
                {CATEGORY_LABELS[company.trigger.category]} ·{" "}
                {formatDate(company.trigger.happenedOn, "long")}
              </span>
            </p>
          ) : (
            <p className="mt-1 text-xs text-muted">
              {company.researchedAt
                ? `Researched ${formatDate(company.researchedAt, "long")}`
                : "Not researched yet"}
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}
