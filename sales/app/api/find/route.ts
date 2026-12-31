import { z } from "zod";
import { findBusinesses, NotFound } from "../../../reader/find.ts";
import { COUNTRY_KEYS, KIND_KEYS } from "../../../reader/kinds.ts";
import { refuse, say } from "../../guard.ts";

export const maxDuration = 60;

const Search = z.object({
  kind: z.enum(KIND_KEYS),
  town: z.string().trim().min(2).max(80),
  country: z.enum(COUNTRY_KEYS),
});

/** Businesses of one kind around a town. Nothing is saved here. */
export async function POST(request: Request) {
  const refusal = await refuse(request);
  if (refusal) return refusal;
  const search = Search.safeParse(await request.json().catch(() => null));
  if (!search.success) return say("Choose a kind, a town and a country.", 400);
  const { kind, town, country } = search.data;
  try {
    return Response.json(await findBusinesses(kind, town, country));
  } catch (error) {
    if (error instanceof NotFound) return say(error.message, 422);
    throw error;
  }
}
