import type { Company, OutreachItem, Sender } from "../../data/model.ts";
import { SEGMENTS } from "../../lib/segments.ts";
import { ANY_QUESTION } from "../outreach/templates.ts";

const LAST: Partial<Record<OutreachItem["kind"], string>> = {
  email: "I sent you an email and wanted to follow up.",
  dm: "I sent you a message on Instagram and wanted to follow up.",
  linkedin: "I wrote to you on LinkedIn and wanted to follow up.",
  visit: "I came by before and wanted to follow up.",
  call: "I tried you before and wanted to follow up.",
  reply: "Thank you for getting back to me.",
};

/** The first words of a call, from what we know and nothing else. */
export function openingOf(
  { segment }: Pick<Company, "segment">,
  person: string | null,
  sender: Sender | null,
  /** The latest thing between us. */
  last: OutreachItem | undefined,
): string {
  const me = sender
    ? `, it’s ${sender.name.split(" ")[0]} from ${sender.business}`
    : "";
  return [
    person ? `Hi, is ${person} there?` : "Hi, who looks after your marketing?",
    `Hi${person ? ` ${person.split(" ")[0]}` : ""}${me}. ${
      (last && LAST[last.kind]) ??
      "We turn footage you already have into short video ads."
    }`,
    SEGMENTS[segment].opener ?? ANY_QUESTION,
  ].join("\n");
}
