import type { Country } from "../../lib/countries.ts";

/**
 * Whether we may keep a bought address for marketing. In Australia and Canada an email needs consent, and a business
 * address that its owner published is the only kind we can have without asking. The United States has no such rule.
 */
export const mayKeepEmail = (country: Country, page: string | null): boolean =>
  country === "US" || !!page;
