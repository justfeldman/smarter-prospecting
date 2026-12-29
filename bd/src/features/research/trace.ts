/** Reads one website while keeping notes of each step, for somebody who checks how we do it. */
import type { Findings } from "../../data/model.ts";
import { siteOf } from "../../lib/sites.ts";
import { acceptsMail, type MailCheck } from "../outreach/mail-domain.ts";
import { Unavailable, Web } from "./web.ts";
import { type JudgedEmail, researchWebsite } from "./website.ts";

export type Trace = {
  steps: { url: string; outcome: string }[];
  emails: (JudgedEmail & { mail: MailCheck | null })[];
  findings: Findings | null;
  problem: string | null;
};

export async function traceWebsite(
  website: string,
  name: string,
): Promise<Trace> {
  const trace: Trace = { steps: [], emails: [], findings: null, problem: null };
  if (!siteOf(website))
    return {
      ...trace,
      problem: "Give the address of a business’s own website.",
    };
  const web = new Web((url, outcome) => trace.steps.push({ url, outcome }));
  try {
    trace.findings = await researchWebsite(
      web,
      website,
      name || siteOf(website)!.split(".")[0],
      new Date(),
      (emails) => (trace.emails = emails.map((e) => ({ ...e, mail: null }))),
    );
    for (const email of trace.emails)
      if (!email.problem) email.mail = await acceptsMail(email.address);
  } catch (error) {
    if (!(error instanceof Unavailable)) console.error(error);
    trace.problem =
      error instanceof Unavailable
        ? error.message
        : "The site could not be understood";
  }
  return trace;
}
