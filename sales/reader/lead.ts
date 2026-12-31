/** Reads one business's own website and makes a lead of it, by fixed rules. Nothing is guessed. */
import { findEvidence, mergeEvidence } from "./evidence.ts";
import { type Document, findPeople, parsePage } from "./extract.ts";
import { KINDS, type Kind } from "./kinds.ts";
import type { Business, Evidence, EvidenceKind, Lead } from "./model.ts";
import { plain } from "./names.ts";
import { canDecide, readable, seniority } from "./seniority.ts";
import { siteOf } from "./sites.ts";
import { Unavailable, type Web } from "./web.ts";

const MOST_PAGES = 5;
const TIME = 25_000;
const ABOUT = /\b(about|our story|who we are)\b/i;
const PEOPLE =
  /\b(team|leadership|our people|staff|founders?|directors?|meet)\b/i;
const CONTACT = /\bcontact\b/i;
const PARKED =
  /\b(domain (name )?(is|may be) for sale|buy this domain|domain (is )?parked|this domain has (expired|been registered)|website (is )?coming soon|under construction|account (has been )?suspended)\b/i;

/** What each thing seen is worth, out of 100, and what we call it. A missing tag only means it was not seen. */
const WORTH: Partial<Record<EvidenceKind, [points: number, text: string]>> = {
  metaTag: [25, "Facebook and Instagram ad tag"],
  tiktokTag: [15, "TikTok ad tag"],
  googleAds: [10, "Google Ads tag"],
  shop: [10, "Sells online"],
  offers: [8, "Changing offers or new products"],
  video: [7, "Video on their site"],
  booking: [6, "Books or signs up online"],
  instagram: [5, "Instagram account"],
  tiktok: [4, "TikTok account"],
};
const NAMED = 10;

type Page = Document & { url: string };

export async function readLead(
  web: Web,
  business: Business,
  kind: Kind | null,
): Promise<Lead> {
  const site = siteOf(business.website);
  if (!site) throw new Unavailable("This is not a business’s own website");
  const evidence: Evidence[] = [];
  const read = async (url: string): Promise<Page> => {
    const { status, type, body, url: at } = await web.read(url);
    if (status >= 400)
      throw new Unavailable(`The site refused or failed (HTTP ${status})`);
    if (type && !/html/i.test(type))
      throw new Unavailable("The site did not return a web page");
    const page = { ...parsePage(body, at), url: at };
    evidence.push(...findEvidence(body, page.lines, at));
    return page;
  };

  const until = Date.now() + TIME;
  const home = await read(
    `https://${business.website.replace(/^https?:\/\//i, "")}`,
  ).catch(
    // Older sites answer only without encryption.
    (first) =>
      read(business.website.replace(/^https:/i, "http:")).catch(() => {
        throw first;
      }),
  );
  if (
    home.lines.join(" ").length < 1500 &&
    PARKED.test(`${home.title} ${home.lines.join(" ")}`)
  )
    throw new Unavailable("The website is parked or not finished");

  const pages = [home];
  const tried = new Set([key(home.url)]);
  // Team pages are often linked only from the page about the business.
  for (const [pattern, most] of [
    [ABOUT, 1],
    [PEOPLE, 2],
    [CONTACT, 1],
  ] as const) {
    let left = most;
    for (const url of pages.flatMap((page) => linksTo(page, pattern))) {
      if (!left || pages.length >= MOST_PAGES || Date.now() > until) break;
      if (tried.has(key(url))) continue;
      tried.add(key(url));
      const page = await read(url).catch((error) => {
        // One missing page does not fail the site.
        if (error instanceof Unavailable) return null;
        throw error;
      });
      if (page && host(page.url) === host(home.url)) {
        pages.push(page);
        left--;
      }
    }
  }

  const name = business.name ?? nameOf(home, site);
  const person = decisionMaker(pages, name);
  const seen = mergeEvidence(evidence)
    .flatMap(({ kind: thing, url }) => {
      const worth = WORTH[thing];
      return worth ? [{ points: worth[0], text: worth[1], url }] : [];
    })
    .sort((a, b) => b.points - a.points);
  const why = seen.slice(0, 4).map(({ text, url }) => ({ text, url }));
  if (person)
    why.unshift({ text: `${person.name}, ${person.title}`, url: person.url });
  const words = kind ? KINDS[kind] : null;
  const first = person?.name.split(" ")[0];
  const work = `We turn footage you already have into short video ads.`;
  return {
    site,
    name,
    kind: words?.label ?? null,
    country: business.country,
    city: business.city,
    locations: business.locations,
    phone: business.phone ?? pages.flatMap(({ phones }) => phones)[0] ?? null,
    website: business.website,
    person: person?.name ?? null,
    title: person?.title ?? null,
    score: seen.reduce((sum, { points }) => sum + points, person ? NAMED : 0),
    why,
    call: [
      person
        ? `Hi, is ${person.name} there?`
        : "Hi, who looks after your marketing?",
      `Hi${first ? ` ${first}` : ""}. ${work}`,
      words?.ask ??
        "Who makes your video ads now, and how often do you change them?",
    ].join("\n"),
    message: first
      ? `Hi ${first}, I came across ${name}${business.city ? ` in ${business.city}` : ""}. I help ${words?.whom ?? "businesses"} turn footage they already have into video ads. Would be great to connect.`
      : null,
    research: {
      emails: [
        ...new Map(
          pages.flatMap(({ emails, url }) =>
            emails.map((address) => [address, { address, url }] as const),
          ),
        ).values(),
      ].slice(0, 4),
      refusesEmail: pages.some(({ lines }) => refusesEmail(lines)),
    },
    source: business.source,
  };
}

/** A site that says this must not be sent marketing email, whatever address it lists. */
export const refusesEmail = (lines: readonly string[]) =>
  lines.some(
    (text) =>
      /\b(no (unsolicited|solicitation|spam (please|allowed))|(do|does) not (send|accept|wish to receive|want).{0,25}(unsolicited|solicitation|commercial (e-?mail|electronic))|unsolicited (commercial )?(e-?mails?|messages) (is|are|will) not)\b/i.test(
        text,
      ) && !/r[eé]sum[eé]|agenc|recruit/i.test(text),
  );

const host = (url: string) => new URL(url).hostname.replace(/^www\./, "");
const key = (url: string) =>
  url
    .replace(/^https?:\/\/(www\.)?/, "")
    .replace(/[/#?]+$/, "")
    .toLowerCase();

/** Links to the same site whose words or address fit, sections before articles. */
function linksTo(page: Page, pattern: RegExp): string[] {
  return page.links
    .filter(({ url, text }) => {
      const { pathname } = new URL(url);
      return (
        host(url) === host(page.url) &&
        text.length < 60 &&
        !/\.(pdf|docx?|jpe?g|png|zip|mp4)$|\/(products?|collections?|blogs?|news)\//i.test(
          pathname,
        ) &&
        (pattern.test(text) || pattern.test(pathname.replace(/[-_/.]/g, " ")))
      );
    })
    .map(({ url }) => url)
    .sort((a, b) => a.length - b.length);
}

const NOT_A_NAME =
  /^i[’'`]m\b|\b(present day|therapist|injector|nurse|gift|cards?|about|hello|team|manager|book|appointment|partner|clinic|studio|store|shop|director|founder|owner|coach|our|jane doe|john doe|john smith|registration|marketing|media|agency|head|lights?|lighting|furniture|sofas?|beds?|bedding|rugs?|chairs?|tables?|lamps?|skin|treatments?|folk|prix|showroom|collections?|designs?|interiors?|homewares?|living|timber|leather|outdoor|makers?)\b/i;
const LOOKS_LIKE_A_NAME =
  /^\p{Lu}[\p{Ll}'’-]+(?:-\p{Lu}\p{Ll}+)?(?: \p{Lu}[\p{L}'’.-]*){1,2}$/u;

/** Who runs it first, then who runs the marketing. Nobody else is worth asking for. */
export function decisionMaker(pages: readonly Page[], business: string) {
  const own = plain(business).split(" ");
  return (
    pages
      .flatMap((page) =>
        findPeople(page).map((person) => ({
          ...person,
          title: readable(person.title)!,
          url: page.url,
        })),
      )
      .filter(
        ({ name, title, email, url }) =>
          canDecide(title) &&
          LOOKS_LIKE_A_NAME.test(name) &&
          !NOT_A_NAME.test(name) &&
          !plain(name)
            .split(" ")
            .every((word) => own.includes(word)) &&
          // A home page mostly quotes customers. Staff are there with their address.
          (url !== pages[0].url || pages.length === 1 || email),
      )
      .sort((a, b) => seniority(a.title) - seniority(b.title))[0] ?? null
  );
}

/** The part of the page's title that looks like the address, or else the address itself. */
export function nameOf(
  { title }: Pick<Document, "title">,
  site: string,
): string {
  const stem = site.split(".")[0].replace(/-/g, "");
  const part = title
    .split(/\s+[|–—•·:-]\s+|\s*[|:]\s*/)
    .map((text) => text.trim())
    .find((text) => {
      const squeezed = plain(text).replaceAll(" ", "");
      return (
        squeezed &&
        text.length <= 60 &&
        (squeezed.includes(stem) ||
          (squeezed.length > 3 && stem.includes(squeezed)))
      );
    });
  return part ?? site;
}
