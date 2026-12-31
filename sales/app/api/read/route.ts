import { z } from "zod";
import { KIND_KEYS } from "../../../reader/kinds.ts";
import { readLead } from "../../../reader/lead.ts";
import { Unavailable, Web } from "../../../reader/web.ts";
import { refuse, say } from "../../guard.ts";

export const maxDuration = 60;

const text = (most: number) =>
  z.string().trim().min(1).max(most).nullable().catch(null);
const Asked = z.object({
  kind: z.enum(KIND_KEYS).nullable(),
  business: z.object({
    name: text(200),
    website: z
      .string()
      .max(500)
      .regex(/^https?:\/\//i),
    phone: text(60),
    city: text(120),
    country: text(60),
    locations: z.number().int().min(1).max(1000),
    source: z.string().max(500),
  }),
});

/** Reads one website. The page asks for them one by one, so each answer comes well within the time a host allows. */
export async function POST(request: Request) {
  const refusal = await refuse(request);
  if (refusal) return refusal;
  const asked = Asked.safeParse(await request.json().catch(() => null));
  if (!asked.success) return say("That is not a website address.", 400);
  try {
    return Response.json(
      await readLead(new Web(), asked.data.business, asked.data.kind),
    );
  } catch (error) {
    if (error instanceof Unavailable) return say(error.message, 422);
    throw error;
  }
}
