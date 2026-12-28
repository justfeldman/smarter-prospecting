import type { Company } from "./company.ts";
import { INDUSTRIES } from "./industries.ts";

/** A call list with the column names NextCall imports. */
export function callListCsv(companies: readonly Company[]): string {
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
      "",
      "",
      company.phone,
      company.email,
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
