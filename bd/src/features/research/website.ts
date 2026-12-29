import { findEvidence, mergeEvidence } from "../fit/evidence.ts";
import type { Evidence, Findings, Quote } from "../../data/model.ts";
import { seniority } from "../../data/seniority.ts";
import {
  type Document,
  findPeople,
  parsePage,
  refusesEmail,
} from "./extract.ts";
import { coreName, namesCompany, plain } from "./names.ts";
import { Unavailable, type Web } from "./web.ts";

const MAX_PAGES = 8;
const PEOPLE =
  /\b(team|leadership|management|our people|staff|executives?|directors?|who we are|meet)\b/i;
const ABOUT = /\b(about|company|our story|history|profile|overview)\b/i;
const CONTACT = /\b(contact|locations?|directory)\b/i;
const NEWS = /\b(news|newsroom|press|blog|announcements?|updates)\b/i;
const PARKED =
  /\b(domain (name )?(is|may be) for sale|buy this domain|domain (is )?parked|parked (free|domain)|this domain has (expired|been registered)|website (is )?coming soon|under construction|account (has been )?suspended|default web ?page)\b/i;

export async function researchWebsite(
  web: Web,
  website: string,
  company: string,
  now = new Date(),
  onEmails?: (judged: JudgedEmail[]) => void,
): Promise<Findings> {
  const home = await readHome(web, website);
  const pages = new Map<string, Document>([[home.url, home.page]]);
  const evidence = [...home.evidence];

  const deadline = Date.now() + 45_000;
  const tried = new Set([key(home.url)]);
  const visit = async (urls: string[], limit: number) => {
    for (const url of urls) {
      if (limit <= 0 || pages.size >= MAX_PAGES || Date.now() > deadline)
        return;
      if (tried.has(key(url))) continue;
      tried.add(key(url));
      const page = await tryRead(web, url);
      if (page) {
        pages.set(page.url, page.page);
        evidence.push(...page.evidence);
        limit--;
      }
    }
  };
  const links = (pattern: RegExp) =>
    [...pages].flatMap(([url, page]) => siteLinks(page, url, pattern));

  await visit(links(ABOUT), 1);
  // Team pages are often linked only from the page about the company.
  await visit(links(PEOPLE), 2);
  await visit(links(CONTACT), 1);
  const newsLinks = links(NEWS);
  await visit(newsLinks, 1);

  const read = [...pages].map(([url, page]) => ({
    url,
    ...page,
  }));
  const own = plain(company).split(" ");
  const people = new Map<string, Findings["people"][number]>();
  for (const page of read) {
    // Posts name customers and authors.
    if (matches(page.url, page.title, NEWS)) continue;
    for (const person of findPeople(page)) {
      if (
        plain(person.name)
          .split(" ")
          .every((word) => own.includes(word))
      )
        continue;
      // A home page mostly quotes customers. Staff are there with their address.
      if (page.url === home.url && read.length > 1 && !person.email) continue;
      const known = people.get(person.name.toLowerCase());
      if (known) known.email ??= person.email;
      else people.set(person.name.toLowerCase(), { ...person, url: page.url });
    }
  }

  const emails = judgeEmails(read, company);
  onEmails?.(emails);
  const named = read.some((page) => mentions(page, page.url, company));
  const refusal = read.flatMap((page) => {
    const text = refusesEmail(page.lines);
    return text ? [{ text, url: page.url }] : [];
  });
  return {
    pages: read.map((page) => page.url),
    movedTo: stem(home.url) === stem(website) ? null : site(home.url),
    namesCompany: named,
    about: aboutText(read, company),
    people: [...people.values()]
      .sort((a, b) => seniority(a.title) - seniority(b.title))
      .slice(0, 20),
    emails: emails
      .filter(({ problem }) => !problem)
      .map(({ address, url }) => ({ address, url })),
    evidence: withName(mergeEvidence(evidence), named, home.url),
    news: findNews(read, daysBefore(now, 540)),
    refusesEmail: refusal[0] ?? null,
  };
}

/** Reads only the home page, to score many companies without a full reading of each. */
export async function checkWebsite(
  web: Web,
  website: string,
  company: string,
): Promise<Evidence[]> {
  const { url, page, evidence } = await readHome(web, website);
  return withName(mergeEvidence(evidence), mentions(page, url, company), url);
}

const mentions = (page: Document, url: string, company: string) =>
  namesCompany(`${page.title} ${page.lines.join(" ")} ${site(url)}`, company);

const withName = (
  evidence: Evidence[],
  named: boolean,
  url: string,
): Evidence[] =>
  named ? evidence : [...evidence, { kind: "unnamed", quote: "", url }];

async function readHome(web: Web, website: string) {
  const home = await readFirst(web, website.replace(/^https?:\/\//, ""));
  const words = home.page.lines.join(" ");
  if (words.length < 1500 && PARKED.test(`${home.page.title} ${words}`))
    throw new Unavailable("The website is parked or not finished");
  return home;
}

async function readFirst(web: Web, bare: string) {
  try {
    return await read(web, `https://${bare}`);
  } catch (error) {
    // Older sites answer only without encryption.
    const first = error;
    try {
      return await read(web, `http://${bare}`);
    } catch {
      throw first;
    }
  }
}

async function read(web: Web, url: string) {
  const response = await web.read(url);
  if (
    response.status === 401 ||
    response.status === 403 ||
    response.status === 429
  )
    throw new Unavailable(`The site refused (HTTP ${response.status})`);
  if (response.status >= 400)
    throw new Unavailable(
      `The site answered with an error (HTTP ${response.status})`,
    );
  if (response.type && !/html/i.test(response.type))
    throw new Unavailable("The site did not return a web page");
  const page = parsePage(response.body, response.url);
  const evidence = findEvidence(response.body, page.lines, response.url);
  return { url: response.url, page, evidence };
}

/** One missing page does not fail the site. */
async function tryRead(web: Web, url: string) {
  try {
    return await read(web, url);
  } catch (error) {
    if (error instanceof Unavailable) return null;
    throw error;
  }
}

const key = (url: string) =>
  url
    .replace(/^https?:\/\/(www\.)?/, "")
    .replace(/[/#?]+$/, "")
    .toLowerCase();

const site = (url: string) => new URL(url).hostname.replace(/^www\./, "");

/** The name in a domain: birch for www.birch.ca and birch.com. */
const stem = (url: string) =>
  site(url)
    .split(".")
    .slice(0, -1)
    .join(".")
    .replace(/\.(co|on)$/, "");

function matches(url: string, text: string, pattern: RegExp): boolean {
  const path = new URL(url).pathname.replace(/[-_/.+]|%20/g, " ");
  return pattern.test(text) || pattern.test(path);
}

/** Links to the same site whose words fit, shortest address first: sections before articles. */
function siteLinks(page: Document, base: string, pattern: RegExp): string[] {
  return page.links
    .filter(
      ({ url, text }) =>
        site(url) === site(base) &&
        !/\.(pdf|docx?|xlsx?|jpe?g|png|gif|zip|mp4)$/i.test(
          new URL(url).pathname,
        ) &&
        text.length < 60 &&
        matches(url, text, pattern),
    )
    .map(({ url }) => url)
    .filter((url, index, all) => all.indexOf(url) === index)
    .sort((a, b) => a.length - b.length);
}

/** An address on the site, and why it is not kept, or null when it is. */
export type JudgedEmail = {
  address: string;
  url: string;
  problem: string | null;
};
const MOST_EMAILS = 8;

/** Which addresses are worth writing to: the company's own, without the ones for job seekers. */
function judgeEmails(
  pages: ({ url: string } & Document)[],
  company: string,
): JudgedEmail[] {
  const found = new Map<string, string>();
  for (const page of pages)
    for (const address of page.emails)
      if (!found.has(address)) found.set(address, page.url);
  const domain = site(pages[0].url);
  const names = [domain, coreName(company).replaceAll(" ", "")];
  const isOther = (address: string) =>
    /^(careers?|jobs?|hr|human|recruit\w*|resumes?|privacy|press|media|updates|webmaster|admin@test)/.test(
      address,
    );
  const useful = [...found.keys()].filter((address) => !isOther(address));
  const judged = [...found].map(([address, url]) => {
    const problem = isOther(address)
      ? "For job seekers, the press or the website itself"
      : // Words run together with an address: "Mailinfo@" beside "info@".
        useful.some((k) => k !== address && address.endsWith(k))
        ? "Another address with words stuck to it"
        : null;
    return { address, url, problem };
  });
  const isOwn = ({ address }: JudgedEmail) => address.endsWith(`@${domain}`);
  const hasOwn = judged.some((email) => !email.problem && isOwn(email));
  // Some use another domain for mail. It counts when it starts like the site or the name.
  const isLike = ({ address }: JudgedEmail) =>
    names.some((n) => n.startsWith(address.split("@")[1].slice(0, 4)));
  let kept = 0;
  return judged.map((email) => {
    if (email.problem) return email;
    if (hasOwn ? !isOwn(email) : !isLike(email))
      return { ...email, problem: "Not at the company’s own domain" };
    return ++kept > MOST_EMAILS
      ? { ...email, problem: `We keep ${MOST_EMAILS} at most` }
      : email;
  });
}

/** The company in its own words. */
function aboutText(
  pages: ({ url: string } & Document)[],
  company: string,
): Quote | null {
  const [home] = pages;
  const about = pages.find(
    (page) => page !== home && matches(page.url, page.title, ABOUT),
  );
  const isProse = (line: string) =>
    line.length >= 90 &&
    / (is|are|has|have|provides?|offers?|been|specializ\w+|serv\w+) /.test(
      line,
    ) &&
    !/cookie|privacy|copyright|©|javascript|browser|technical storage|autocomplete|\$\d/i.test(
      line,
    ) &&
    (/\b(we|our|founded|established|since)\b/i.test(line) ||
      namesCompany(line, company));
  const text = about?.lines.find(isProse);
  if (about && text) return { text: shorten(text), url: about.url };
  if (home.description && home.description.length >= 50)
    return { text: shorten(home.description), url: home.url };
  const line = home.lines.find(isProse);
  return line ? { text: shorten(line), url: home.url } : null;
}

function shorten(text: string): string {
  if (text.length <= 400) return text;
  const end = Math.max(text.lastIndexOf(". ", 400) + 1, 0);
  return end > 120
    ? text.slice(0, end)
    : `${text.slice(0, text.lastIndexOf(" ", 400))}…`;
}

/** Recent headlines on the news page that have a date beside them. */
function findNews(
  pages: ({ url: string } & Document)[],
  since: string,
): Findings["news"] {
  const page = pages.find((p, index) => index > 0 && matches(p.url, "", NEWS));
  if (!page) return [];
  const seen = new Set<string>();
  const headlines = page.links.filter(({ url, text }) => {
    const fits =
      text.length >= 25 &&
      text.length <= 160 &&
      text.split(" ").length >= 4 &&
      site(url) === site(page.url) &&
      key(url) !== key(page.url) &&
      !seen.has(text) &&
      // Links in the menu are on every page.
      !pages[0].links.some((link) => link.text === text);
    if (fits) seen.add(text);
    return fits;
  });
  const dates = headlineDates(page.lines, [...seen]);
  return headlines
    .flatMap(({ url, text }) => {
      const date = dates.get(text);
      const title = text.replace(/^Continue reading\s*|[“”]/g, "");
      // Without a date it may be a product or an old post, so it is not called news.
      return date && date >= since ? [{ title, url, date }] : [];
    })
    .slice(0, 3);
}

function daysBefore(now: Date, days: number): string {
  return new Date(now.getTime() - days * 86_400_000).toISOString().slice(0, 10);
}

const MONTHS = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");

/**
 * The date of each headline. Sites put it above, below or beside, always the same way on one
 * page, so the place that works for most headlines is used for all. Otherwise a headline could
 * take the date of its neighbour.
 */
function headlineDates(
  lines: string[],
  headlines: string[],
): Map<string, string> {
  let best = new Map<string, string>();
  for (const offset of [0, 1, -1, 2, -2]) {
    const dates = new Map<string, string>();
    for (const headline of headlines) {
      const at = lines.findIndex((line) => line.includes(headline));
      const date = at < 0 ? null : readDate(lines[at + offset] ?? "");
      if (date) dates.set(headline, date);
    }
    if (dates.size > best.size) best = dates;
  }
  return best;
}

export function readDate(text: string): string | null {
  const iso = /\b(20\d\d)-(\d\d)-(\d\d)\b/.exec(text);
  if (iso) return iso[0];
  const month = "(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?";
  const day = "(\\d{1,2})(?:st|nd|rd|th)?";
  const first = new RegExp(`\\b${month} ${day},? (20\\d\\d)\\b`, "i").exec(
    text,
  );
  const second = new RegExp(`\\b${day} ${month},? (20\\d\\d)\\b`, "i").exec(
    text,
  );
  const [m, d, y] = first
    ? [first[1], first[2], first[3]]
    : second
      ? [second[2], second[1], second[3]]
      : [];
  if (!m || !d || +d < 1 || +d > 31) return null;
  const number = MONTHS.indexOf(m.toLowerCase().slice(0, 3)) + 1;
  return `${y}-${String(number).padStart(2, "0")}-${d.padStart(2, "0")}`;
}
