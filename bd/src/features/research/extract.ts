/**
 * Fixed rules that read facts out of a page. Each fact keeps the words it came from. Nothing is
 * guessed: a person needs both a name and a job title that the site puts together.
 */
import * as cheerio from "cheerio";
import type { Findings, Signal } from "../../data/model.ts";

type FoundPerson = Omit<Findings["people"][number], "url">;

export type Document = {
  title: string;
  description: string | null;
  /** Visible text, one line for each block on the page. */
  lines: string[];
  links: { url: string; text: string }[];
  emails: string[];
  /** The day the page itself says it was published. */
  published: string | null;
  jsonPeople: FoundPerson[];
};

const BLOCKS =
  "address,article,aside,blockquote,br,dd,div,dl,dt,figcaption,footer,form,h1,h2,h3,h4,h5,h6,header,hr,li,main,nav,ol,option,p,section,table,tbody,td,th,tr,ul";

export function parsePage(html: string, url: string): Document {
  const $ = cheerio.load(html);
  const meta = (name: string) =>
    clean(
      $(`meta[name="${name}"], meta[property="${name}"]`)
        .first()
        .attr("content") ?? "",
    ) || null;

  const json: unknown[] = [];
  $('script[type="application/ld+json"]').each((_, script) => {
    try {
      json.push(JSON.parse($(script).text()));
    } catch {
      // Broken data is ignored.
    }
  });

  const links: Document["links"] = [];
  const emails = new Set<string>();
  $("a[href]").each((_, anchor) => {
    const href = $(anchor).attr("href")!.trim();
    const mail = /^mailto:([^?]+)/i.exec(href);
    if (mail) {
      const address = emailIn(safeDecode(mail[1]));
      if (address) emails.add(address);
      return;
    }
    try {
      const target = new URL(href, url);
      target.hash = "";
      if (/^https?:$/.test(target.protocol))
        links.push({ url: target.href, text: clean($(anchor).text()) });
    } catch {
      // Not a web address.
    }
  });

  const published = dateIn(
    meta("article:published_time") ??
      meta("datePublished") ??
      nodes(json).find((node) => node.datePublished)?.datePublished ??
      $("time[datetime]").first().attr("datetime"),
  );
  const title = meta("og:title") ?? clean($("title").first().text());
  const description = meta("description") ?? meta("og:description");

  $("script,style,noscript,svg,template,iframe,select").remove();
  $(BLOCKS).before("\n").after("\n");
  const lines = $("body")
    .text()
    .split("\n")
    .map(clean)
    .filter((line, index, all) => line && line !== all[index - 1]);
  for (const line of lines) {
    for (const [address] of line.matchAll(EMAILS))
      emails.add(address.toLowerCase());
  }

  return {
    title,
    description,
    lines,
    links,
    emails: [...emails].filter(isRealEmail),
    published,
    jsonPeople: nodes(json).flatMap(jsonPerson),
  };
}

const EMAILS = /[\w.+'-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}/gi;

function emailIn(text: string): string | null {
  return text.match(EMAILS)?.[0].toLowerCase() ?? null;
}

function isRealEmail(email: string): boolean {
  return !/\.(png|jpe?g|gif|webp|svg|css|js)$|@(example|mail|domain|yourdomain|email|sentry|wixpress|mysite|company)\.|\.wixpress\.com$|sentry/.test(
    email,
  );
}

function safeDecode(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

export function clean(text: string): string {
  return text
    .replace(/[\u200b-\u200f\ufeff\u00ad]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

type Node = Record<string, unknown>;

/** Every object in the page's structured data, however deep. */
function nodes(value: unknown): Node[] {
  if (Array.isArray(value)) return value.flatMap(nodes);
  if (!value || typeof value !== "object") return [];
  return [value as Node, ...Object.values(value).flatMap(nodes)];
}

function jsonPerson(node: Node): FoundPerson[] {
  if (node["@type"] !== "Person") return [];
  const name = personName(clean(String(node.name ?? "")));
  const title = clean(String(node.jobTitle ?? ""));
  return name && isJobTitle(title) ? [{ name, title, email: null }] : [];
}

function dateIn(value: unknown): string | null {
  const day = /^\s*(\d{4}-\d{2}-\d{2})/.exec(String(value ?? ""))?.[1];
  return day && !Number.isNaN(Date.parse(day)) ? day : null;
}

// People

const ROLE =
  /\b(owner|co-?owner|founder|co-?founder|president|vice[- ]president|v\.?p\.?|evp|svp|avp|ceo|cfo|coo|cto|cio|chief [a-z]+(?: [a-z]+)? officer|director|general manager|managing partner|partner|principal|proprietor|controller|comptroller|manager|head of [a-z]+|superintendent|supervisor)\b/i;

/** Words that show a line is a sentence or a heading about jobs, and not somebody's title. */
const NOT_TITLE =
  /\b(our|your|you|we|us|the company|is|are|was|were|has|have|will|with a|contact|meet|apply|years|hiring|wanted|required|needed|job|career|system|software|solutions?|download|read more|click|partners? with|become|login|portal)\b|[?!:]|\.\s|\d{3}/i;

export function isJobTitle(text: string): boolean {
  return (
    text.length >= 2 &&
    text.length <= 80 &&
    text.split(" ").length <= 10 &&
    ROLE.test(text) &&
    !NOT_TITLE.test(text) &&
    // "Birch Pipe Company, Manager" is a customer: the role comes first at the company itself.
    ROLE.test(text.split(/[,|]/)[0]) &&
    /^(?!An? )[A-Z(]/.test(text)
  );
}

const CREDENTIALS =
  /,?\s*\(?\b(CPA|CA|CGA|CMA|MBA|P\.? ?Eng\.?|PMP|CCS|CITP|FCILT|CIP|RIBO|CFA|PhD|B\.?Sc|B\.?A|B\.?Comm?|LL\.?B|CET|C\.?E\.?T|CHRL|CHRP|SCMP|GSC|CRSP|ICD\.D)\b\.?\)?/g;

const NOT_NAME = new Set(
  `about account accounting accounts action address administration advantage agency air all and ap apply ar assistant associate auto automation
   automotive avenue bank billing blog board boulevard brampton branch brand brands building business buy call canada canadian
   care career careers cargo cart case catalog category centre center central certified chief city civil class clearance client clients cold collections commercial
   community company compliance concrete construction contact contract contractor control cookie core corporate credit
   custom customer customs data dealer delivery department design details development digital direct director dispatch
   distribution division document drive driver east electric electrical email emergency employee energy engineering
   environmental equipment estimating estimator event events executive experience export facility family fax field finance financial find
   fleet floor follow food for foods founder freight from full general get global google green ground group guide head health heating help high
   history home hours human import in inc industrial industry information innovation inquiries inside installation
   insurance integrated interior international inventory is it job join key know land latest lead leadership learn legal
   limited linkedin local location logistics ltd machine main maintenance management manager managing manufacturing marketing
   materials mechanical media meet member metal mission mississauga more national network new news next north number
   of office online ontario operations operator order our outside owner packaging page paper parts partner partners payable people phone
   policy power premium president press price principal privacy procurement product production products professional
   profile program project projects promotions property purchasing quality quick quote range read real receivable regional rental repair request
   research residential resources retail review road roofing safety sales schedule search security senior service services shipping shop
   shipment site smart social software solution solutions south special staff stainless steel steering store story strategic street supply support
   sustainability system systems team technical technology terms territory testimonials the to tool tools toronto tour track tracking trade training
   transport transportation truck trucking union united us value vehicle vendor vice view vision warehouse warranty waste water we web welcome
   west wholesale why with work workshop world year years your plant shift executive evp svp vp ceo cfo coo mr mrs ms dr sr jr hon
   canadas america american europe asia china india quebec alberta calgary montreal vancouver ottawa winnipeg edmonton hamilton burlington
   monday tuesday wednesday thursday friday saturday sunday january february march april june july august september october november december
   at discover life republic terminal database administrator specialties specialty community coast plaza park square enterprises enterprise railings trusted estimates lunch happy great best good free fast plus pro max ultra super bay lake ave st rd blvd dr unit suite p.o box`
    .split(/\s+/)
    .filter(Boolean),
);

/** The name if the text is a person's name and nothing else, tidied. */
export function personName(text: string): string | null {
  const name = text
    .replace(CREDENTIALS, "")
    .replace(/^(Mr|Mrs|Ms|Dr|Miss)\.?\s+/i, "")
    .replace(/\s*[(“"][^)”"]{1,20}[)”"]\s*/g, " ")
    .replace(/[\s,|–-]+$/, "")
    .trim();
  const words = name.split(" ");
  if (words.length < 2 || words.length > 4 || name.length > 40) return null;
  const upper = name === name.toUpperCase();
  for (const [index, word] of words.entries()) {
    if (NOT_NAME.has(word.toLowerCase().replace(/[.,]/g, ""))) return null;
    const middle = index > 0 && index < words.length - 1;
    const isInitial = /^\p{Lu}\.?$/u.test(word);
    const isWord = upper
      ? /^\p{Lu}[\p{Lu}'’-]+$/u.test(word)
      : /^(\p{Lu}[\p{L}'’]*\p{Ll})(-\p{Lu}[\p{L}'’]*)*$/u.test(word) ||
        (middle &&
          /^(de|da|del|di|van|von|der|la|le|bin|al|dos|el)$/.test(word));
    if (!isWord && !(isInitial && index < words.length)) return null;
  }
  // At least one full word on each side: "A B" and "J. R." are not names.
  if (words.filter((word) => word.replace(".", "").length > 1).length < 2)
    return null;
  return upper
    ? name.toLowerCase().replace(/(^|[\s'’-])\p{L}/gu, (c) => c.toUpperCase())
    : name;
}

const TESTIMONIAL =
  /testimonial|(clients?|customers?|people|they) (are )?say|happy (clients|customers)|^[“"]|[”"]$/i;

/** People a page names together with a job title. */
export function findPeople(page: Document): FoundPerson[] {
  const found = new Map<string, FoundPerson>();
  const add = (name: string | null, title: string, near: string[]) => {
    if (near.some((line) => TESTIMONIAL.test(line))) return;
    title = title.replace(/^[\s,|–-]+|[\s,|–-]+$/g, "");
    if (!name || !isJobTitle(title) || personName(title)) return;
    // "Andre Birch, CEO Birch" is a customer named after their own company.
    const surname = name.split(" ").at(-1)!.toLowerCase();
    if (title.toLowerCase().split(/\W+/).includes(surname)) return;
    const key = name.toLowerCase();
    if (!found.has(key))
      found.set(key, { name, title, email: emailFor(name, near, page.emails) });
  };
  const { lines } = page;
  for (const [index, line] of lines.entries()) {
    const near = lines.slice(Math.max(0, index - 2), index + 7);
    if (line.length <= 110) {
      // "Dana Whitlock, Operations Manager" and "Operations Manager: Dana Whitlock"
      for (const mark of line.matchAll(/\s*[,|:•]\s*|\s+[–—-]\s+/g)) {
        const left = line.slice(0, mark.index);
        const right = line.slice(mark.index + mark[0].length);
        add(personName(left), right, near);
        // Under a name, "Sales Manager - Conveyor Belting" is all title.
        if (!personName(lines[index - 1] ?? ""))
          add(personName(right), left, near);
      }
    }
    const next = lines[index + 1];
    if (next === undefined) continue;
    // A name with the title on the line below. Cards that put the title first are rarer and
    // look the same when read down a list, so they are read only when nothing else fits.
    const name = personName(line);
    if (name && isJobTitle(next)) add(name, next, near);
  }
  if (!found.size) {
    for (const [index, line] of lines.entries()) {
      const next = lines[index + 1];
      if (next && isJobTitle(line))
        add(personName(next), line, lines.slice(index, index + 6));
    }
  }
  for (const person of found.values()) {
    // An address that is only a first name counts if nobody else on the page has that name.
    const [first] = person.name.toLowerCase().split(" ");
    const sharing = [...found.keys()].filter((k) => k.startsWith(`${first} `));
    if (sharing.length === 1)
      person.email ??=
        page.emails.find((email) => email.split("@")[0] === first) ?? null;
  }
  for (const person of page.jsonPeople)
    if (!found.has(person.name.toLowerCase()))
      found.set(person.name.toLowerCase(), person);
  return [...found.values()];
}

/** An address belongs to somebody only if it contains their name. */
export function emailFor(
  name: string,
  near: string[],
  all: string[],
): string | null {
  const words = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z\s-]/g, "")
    .split(/[\s-]+/)
    .filter((word) => word.length > 1);
  const [first, last] = [words[0], words.at(-1)!];
  const local = (email: string) => email.split("@")[0].replace(/[^a-z]/g, "");
  const fits = (email: string) => {
    const box = local(email);
    return (
      (last.length >= 3 && box.includes(last) && box.includes(first[0])) ||
      box === first + last[0]
    );
  };
  const certain = all.filter(fits);
  if (certain.length === 1) return certain[0];
  // A first name alone is enough only right beside the person.
  const beside = near.flatMap((line) => line.toLowerCase().match(EMAILS) ?? []);
  return beside.find((email) => local(email) === first) ?? null;
}

// Openings

const SIGNALS: {
  label: string;
  why: string;
  pattern: RegExp;
  /** Read only from pages about jobs: elsewhere these are titles of people already there. */
  jobsOnly?: true;
}[] = [
  {
    label: "Hiring for office work",
    jobsOnly: true,
    why: "They are about to pay for work that AI can take over in part. Ask what the new person will spend the day on.",
    pattern:
      /\b(data entry|order entry|customer (service|support|care|experience) (representative|rep|specialist|coordinator|associate|agent)|dispatcher|accounts (payable|receivable) (clerk|specialist|coordinator|administrator)|administrative assistant|office administrator|inside sales (representative|rep|coordinator)|receptionist|bookkeeper|estimator|logistics coordinator|document(ation)? (clerk|specialist))\b/i,
  },
  {
    label: "Orders arrive by fax, email or form",
    why: "Somebody is probably typing these into a system by hand. Ask who, and how many a day.",
    pattern:
      /\b((fax|e-?mail|send)( us| in)? your (purchase )?orders?|orders? (can be|may be|are) (placed|sent|submitted|faxed|e-?mailed)|(place|submit) (an|your) orders? (by|via) (phone|fax|e-?mail)|(printable|download(able)?|pdf|fax) order forms?|orders?@[a-z])/i,
  },
  {
    label: "Quotes on request",
    why: "Each request needs a person to read it and price it. Ask how long a quote takes and how many are never followed up.",
    pattern:
      /\b((request|get|ask for|receive|submit)( a| an| your)?( free| no[- ]obligation| instant| fast)* (quotes?|quotations?|estimates?)|request for (quote|quotation)|rfqs?|(free|no[- ]obligation) (quotes?|estimates?))\b/i,
  },
  {
    label: "Order or shipment tracking",
    why: "Customers here care where things are. Ask how many still call or email for an update.",
    pattern:
      /\b(track( and trace|ing number)|track (your|a|my) (order|shipment|load|package|delivery)|(shipment|order|load) (status|tracking)|check (your )?order status)\b/i,
  },
  {
    label: "Paper forms",
    why: "Forms that are printed, filled in and sent back get retyped. Ask what happens to one after it arrives.",
    pattern:
      /\b(credit application( form)?|(complete|fill (in|out)) (and|the|this) .{0,30}(fax|return) |download (the |our )?(credit|account|application|registration) (application|form)s?)\b/i,
  },
  {
    label: "Several locations",
    why: "Branches often keep their own spreadsheets and answer the same questions. Ask what gets copied between them.",
    pattern:
      /\b((\d+|two|three|four|five|six|seven|eight|nine|ten|multiple|several) (locations|branches|warehouses|offices|distribution cent(er|re)s)( (across|in|throughout) [A-Z][\w ,]{2,40})?)\b/i,
  },
];

export function findSignals(
  pages: { url: string; lines: string[]; isJobs: boolean }[],
): Signal[] {
  return SIGNALS.flatMap(({ label, why, pattern, jobsOnly }) => {
    for (const { url, lines, isJobs } of pages) {
      if (jobsOnly && !isJobs) continue;
      const line = lines.find(
        (text) =>
          pattern.test(text) &&
          // "Contact your inside sales representative" is not an opening.
          !(jobsOnly && (text.length > 120 || /\byour?\b/i.test(text))),
      );
      if (line) return [{ label, why, quote: around(line, pattern), url }];
    }
    return [];
  });
}

/** The matching words with enough around them to judge. */
function around(line: string, pattern: RegExp): string {
  if (line.length <= 200) return line;
  const at = pattern.exec(line)!.index;
  const from = Math.max(0, line.lastIndexOf(" ", Math.max(0, at - 70)));
  const to = line.indexOf(" ", at + 110);
  return `${from ? "…" : ""}${line.slice(from, to < 0 ? undefined : to).trim()}${to < 0 ? "" : "…"}`;
}

/** A site that says this must not be sent marketing email, whatever address it lists. */
export function refusesEmail(lines: string[]): string | null {
  const pattern =
    /\b(no (unsolicited|solicitation|spam)|(do|does) not (send|accept|wish to receive|want).{0,25}(unsolicited|solicitation|commercial (e-?mail|electronic))|unsolicited (commercial )?(e-?mails?|messages) (is|are|will) not)\b/i;
  const line = lines.find(
    (text) => pattern.test(text) && !/r[eé]sum[eé]|agenc|recruit/i.test(text),
  );
  return line ? around(line, pattern) : null;
}
