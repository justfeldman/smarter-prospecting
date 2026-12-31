import { settings } from "../../guard.ts";
import { COUNTRIES, KINDS } from "../../../reader/kinds.ts";

export const dynamic = "force-dynamic";

/** What the page needs to start. The key is Supabase's public one: the rules in the database do the guarding. */
export const GET = () =>
  Response.json({
    ...settings(),
    kinds: Object.entries(KINDS).map(([id, { label }]) => [id, label]),
    countries: Object.entries(COUNTRIES),
  });
