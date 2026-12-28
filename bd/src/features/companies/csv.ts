import type { Company, RecordSummary } from "../../data/model.ts";
import { INDUSTRIES } from "../../lib/industries.ts";

/** A call list with the column names NextCall imports. */
export function callListCsv(
  companies: readonly Company[],
  summaries: Record<string, RecordSummary>,
): string {
  const rows = [
    [
      "Company",
      "Contact",
      "Title",
      "Phone",
      "Email",
      "Type",
      "Location",
      "Notes",
    ],
    ...companies.map((company) => [
      company.name,
      summaries[company.id]?.lead?.name,
      summaries[company.id]?.lead?.title,
      summaries[company.id]?.lead?.phone ?? company.phone,
      summaries[company.id]?.lead?.email ?? company.email,
      company.activity ?? INDUSTRIES[company.industry].label,
      company.address,
      company.website?.replace("http://", ""),
    ]),
  ];
  return (
    "\uFEFF" + rows.map((row) => row.map(cell).join(",")).join("\r\n") + "\r\n"
  );
}

function cell(value: string | null | undefined): string {
  const text = value ?? "";
  // A leading = + - or @ would run as a formula when Excel opens the file.
  const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
}
