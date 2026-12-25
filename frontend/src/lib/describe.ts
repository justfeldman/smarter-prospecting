import type { Company } from "@/types";

/** One line under a company name: what it does and where, as far as is known. */
export function describe(company: Company) {
  return (
    [company.industry, company.headquarters].filter(Boolean).join(", ") ||
    company.website ||
    "No details yet"
  );
}
