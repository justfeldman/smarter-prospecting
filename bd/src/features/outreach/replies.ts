/** Reads a mailbox for answers from companies we wrote to. Everything else in it is left alone. */
import type { Company, Contact, Pipeline, Touch } from "../../data/model.ts";
import { siteOf } from "../../lib/sites.ts";

export type Message = {
  from: string;
  subject: string;
  /** The start of the message is enough. */
  text: string;
  /** Null when the file does not say. */
  at: string | null;
};

export type Reply = {
  companyId: string;
  /** "no" asks us to stop. */
  kind: "reply" | "no";
  subject: string;
};

const AUTOMATIC =
  /^(automatic reply|auto(matic)?[- ]?(reply|response)|out of (the )?office|réponse automatique|undeliverable|delivery (status|has failed)|mail delivery)/i;
const MACHINE = /^(mailer-daemon|postmaster|no-?reply|do-?not-?reply)/i;
const REFUSES =
  /\b(no,? thank(s| you)|not interested|unsubscribe|remove (me|us)|take (me|us) off|(stop|don['’]?t|do not) (e-?mail|contact|writ|send)\w*|pas intéressé|désabonner)/i;
/** Where the message they are answering begins. Our own words must not count as theirs. */
const QUOTED =
  /(^|\n)\s*(>|-{2,}\s*original message|_{5,}|from:\s|on .{5,200}wrote:|le .{5,200}écrit\s?:)|\bOn (mon|tue|wed|thu|fri|sat|sun)\w*,? .{5,200}wrote:|\bFrom: .{3,200}(Sent|Date): /im;

const own = (text: string) => text.slice(0, QUOTED.exec(text)?.index);

/** Finds the company an email address belongs to: one we know, or any at its own website. */
export function addressBook(
  companies: readonly Company[],
  contacts: ReadonlyMap<string, Contact[]>,
): (address: string) => string | undefined {
  const byAddress = new Map<string, string>();
  const bySite = new Map<string, string>();
  for (const { id, email, website } of companies) {
    for (const address of [
      email,
      ...(contacts.get(id) ?? []).map((c) => c.email),
    ])
      if (address) byAddress.set(address.toLowerCase(), id);
    const site = siteOf(website);
    if (site) bySite.set(site, id);
  }
  return (text) => {
    const address = text.trim().toLowerCase();
    return byAddress.get(address) ?? bySite.get(address.split("@")[1]);
  };
}

export function findReplies(
  messages: readonly Message[],
  companies: readonly Company[],
  contacts: ReadonlyMap<string, Contact[]>,
  pipelines: Record<string, Pipeline>,
  touches: readonly Touch[],
): Reply[] {
  const first = new Map<string, string>();
  for (const { companyId, kind, at } of touches)
    if (kind === "email" && !first.has(companyId)) first.set(companyId, at);
  const companyOf = addressBook(
    companies.filter(({ id }) => first.has(id)),
    contacts,
  );
  const found = new Map<string, Reply>();
  for (const { from, subject, text, at } of messages) {
    const address = from.trim().toLowerCase();
    const [name, domain] = address.split("@");
    if (!domain || MACHINE.test(name) || AUTOMATIC.test(subject.trim()))
      continue;
    const id = companyOf(address);
    if (!id) continue;
    // Without a date, only an answer to something counts.
    if (at ? at < first.get(id)! : !/^\s*(re|aw|sv|ré)\s*:/i.test(subject))
      continue;
    const kind = REFUSES.test(own(text)) ? "no" : "reply";
    const stage = pipelines[id]?.stage;
    if (stage === "notFit" || (kind === "reply" && stage !== "contacted"))
      continue;
    // Asking us to stop outweighs anything else they wrote.
    if (kind === "no" || !found.has(id))
      found.set(id, { companyId: id, kind, subject: subject.slice(0, 200) });
  }
  return [...found.values()];
}

/** Reads the file that Outlook writes with "Export to a file", in English. */
export function readExport(csv: string): Message[] | null {
  const [head, ...rows] = parseCsv(
    csv.replace(/^\uFEFF/, "").replaceAll("\r\n", "\n"),
  );
  const column = (...names: string[]) =>
    names
      .map((name) => head?.findIndex((h) => h.trim().toLowerCase() === name))
      .find((index) => index !== undefined && index >= 0);
  const from = column("from: (address)", "from address", "from");
  const subject = column("subject");
  const body = column("body", "text", "preview");
  const at = column("received", "date");
  if (from === undefined || subject === undefined) return null;
  return rows.map((row) => {
    const moment = at === undefined ? NaN : Date.parse(row[at] ?? "");
    return {
      from: row[from] ?? "",
      subject: row[subject] ?? "",
      text: body === undefined ? "" : (row[body] ?? "").slice(0, 2000),
      at: Number.isNaN(moment) ? null : new Date(moment).toISOString(),
    };
  });
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [[""]];
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const row = rows.at(-1)!;
    const char = text[i];
    if (quoted) {
      if (char !== '"') row[row.length - 1] += char;
      else if (text[i + 1] === '"') row[row.length - 1] += text[++i];
      else quoted = false;
    } else if (char === '"') quoted = true;
    else if (char === ",") row.push("");
    else if (char === "\n") rows.push([""]);
    else row[row.length - 1] += char;
  }
  return rows.filter((row) => row.length > 1);
}
