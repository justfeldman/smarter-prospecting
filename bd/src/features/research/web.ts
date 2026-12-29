/**
 * Reads public web pages. Every address, redirects included, is checked before connecting, so a
 * bad link cannot reach this computer or its home network. Robots.txt is respected, requests to
 * one site are spaced out and pages are capped.
 */
import { lookup } from "node:dns";
import { lookup as resolve } from "node:dns/promises";
import { BlockList, isIP, type LookupFunction } from "node:net";
import { setTimeout as sleep } from "node:timers/promises";
import robotsParser from "robots-parser";
import { Agent, type Dispatcher, EnvHttpProxyAgent, request } from "undici";

const USER_AGENT = "ProspectMapResearch/0.1";
const MAX_BYTES = 6_000_000;
const MAX_REDIRECTS = 5;
const SPACING = 1_000;
const TIMEOUT = 12_000;

type Robot = ReturnType<typeof robotsParser>;

/** The source could not be read. The message is shown to the user. */
export class Unavailable extends Error {}
/** Nobody answered at this address. */
class NoAnswer extends Unavailable {}

const PRIVATE = new BlockList();
for (const [address, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 3],
] as const) {
  PRIVATE.addSubnet(address, prefix);
}
// Public IPv6 is 2000::/3, except the ranges that carry another address inside.
const PUBLIC6 = new BlockList();
PUBLIC6.addSubnet("2000::", 3, "ipv6");
const TUNNEL6 = new BlockList();
TUNNEL6.addSubnet("2001::", 23, "ipv6");
TUNNEL6.addSubnet("2001:db8::", 32, "ipv6");
TUNNEL6.addSubnet("2002::", 16, "ipv6");

export function isPublicAddress(address: string): boolean {
  switch (isIP(address)) {
    case 4:
      return !PRIVATE.check(address);
    case 6:
      return PUBLIC6.check(address, "ipv6") && !TUNNEL6.check(address, "ipv6");
    default:
      return false;
  }
}

/** Refuses anything but an ordinary public web address. */
export function checkUrl(url: URL): void {
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.port ||
    url.username ||
    url.password ||
    (isIP(host)
      ? !isPublicAddress(host)
      : !host.includes(".") || /\.(local|internal|localhost)\.?$/.test(host))
  ) {
    throw new Unavailable("This is not a public website address");
  }
}

/** Checks the address at the moment of connecting, so it cannot change in between. */
const publicLookup: LookupFunction = (hostname, options, callback) => {
  lookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error, "", 4);
    if (
      !addresses.length ||
      !addresses.every((a) => isPublicAddress(a.address))
    )
      return callback(new Unavailable("This is not a public website"), "", 4);
    if (options.all) callback(null, addresses);
    else callback(null, addresses[0].address, addresses[0].family);
  });
};

const usesProxy = !!(process.env.https_proxy ?? process.env.HTTPS_PROXY);

export type Page = { url: string; status: number; type: string; body: string };

export class Web {
  private readonly dispatcher: Dispatcher = usesProxy
    ? new EnvHttpProxyAgent()
    : new Agent({ connect: { lookup: publicLookup, timeout: TIMEOUT } });
  private readonly onRead?: (url: string, outcome: string) => void;
  private readonly nextTurn = new Map<string, number>();
  private readonly robots = new Map<string, Promise<Robot>>();

  /** `onRead` is told about every request, for somebody who wants to see how it goes. */
  constructor(onRead?: (url: string, outcome: string) => void) {
    this.onRead = onRead;
  }

  /** Reads a page if the site's robots.txt allows it. */
  async read(address: string): Promise<Page> {
    const url = new URL(address);
    try {
      return await this.follow(url);
    } catch (error) {
      if (!(error instanceof NoAnswer) || url.protocol !== "http:") throw error;
      // Some sites answer only on their secure address.
      url.protocol = "https:";
      return this.follow(url);
    }
  }

  private async follow(address: URL): Promise<Page> {
    let url = address;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      checkUrl(url);
      // Undefined when the rules say nothing about this address.
      const rules = await this.robotsFor(url);
      if (rules.isAllowed(url.href, USER_AGENT) === false) {
        this.onRead?.(url.href, "Not read: robots.txt asks us not to");
        throw new Unavailable("The site asks robots not to read it");
      }
      const page = await this.fetch(url);
      if (!page.location) return page;
      url = new URL(page.location, url);
    }
    throw new Unavailable("The site redirected too many times");
  }

  private robotsFor(url: URL): Promise<Robot> {
    let rules = this.robots.get(url.origin);
    if (!rules) {
      rules = this.readRobots(new URL("/robots.txt", url));
      this.robots.set(url.origin, rules);
    }
    return rules;
  }

  private async readRobots(robotsUrl: URL): Promise<Robot> {
    let url = robotsUrl;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      checkUrl(url);
      const page = await this.fetch(url);
      if (page.location) {
        url = new URL(page.location, url);
      } else if (page.status < 300) {
        return robotsParser(robotsUrl.href, page.body);
      } else if (
        page.status >= 400 &&
        page.status < 500 &&
        ![401, 403, 429].includes(page.status)
      ) {
        return robotsParser(robotsUrl.href, ""); // No rules published.
      } else {
        throw new Unavailable(`The site refused (HTTP ${page.status})`);
      }
    }
    throw new Unavailable("The site redirected too many times");
  }

  private async fetch(url: URL): Promise<Page & { location?: string }> {
    try {
      const page = await this.connect(url);
      this.onRead?.(
        url.href,
        page.location
          ? `Sent on to ${page.location}`
          : `HTTP ${page.status}, ${Math.ceil(page.body.length / 1000)} KB`,
      );
      return page;
    } catch (error) {
      this.onRead?.(url.href, (error as Error).message);
      throw error;
    }
  }

  private async connect(url: URL): Promise<Page & { location?: string }> {
    await this.waitFor(url.host);
    try {
      if (usesProxy) {
        // The proxy connects for us, so this is the only place to look.
        const found = await resolve(url.hostname, { all: true }).catch(
          () => [],
        );
        if (found.some((a) => !isPublicAddress(a.address)))
          throw new Unavailable("This is not a public website");
      }
      const response = await request(url, {
        dispatcher: this.dispatcher,
        headers: { "user-agent": USER_AGENT, accept: "text/html,*/*;q=0.5" },
        signal: AbortSignal.timeout(TIMEOUT),
      });
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of response.body) {
        size += chunk.length;
        if (size > MAX_BYTES) throw new Unavailable("The page was too large");
        chunks.push(chunk);
      }
      const redirect = response.statusCode >= 300 && response.statusCode < 400;
      const type = String(response.headers["content-type"] ?? "");
      return {
        url: url.href,
        status: response.statusCode,
        type,
        body: decode(Buffer.concat(chunks), type),
        location: redirect
          ? String(response.headers.location ?? "")
          : undefined,
      };
    } catch (error) {
      if (error instanceof Unavailable) throw error;
      const cause = error as { code?: string; name?: string; cause?: unknown };
      if (cause.cause instanceof Unavailable) throw cause.cause;
      if (cause.code === "ENOTFOUND")
        throw new Unavailable("The website address no longer exists");
      if (/CERT|SSL|TLS|ALTNAME/.test(cause.code ?? ""))
        throw new Unavailable("The site’s security certificate is not valid");
      throw new NoAnswer(
        cause.name === "TimeoutError"
          ? "The site took too long to answer"
          : "The site could not be reached",
      );
    }
  }

  /** Requests to one site take turns, one second apart. */
  private async waitFor(host: string): Promise<void> {
    const now = Date.now();
    const turn = Math.max(now, this.nextTurn.get(host) ?? 0);
    this.nextTurn.set(host, turn + SPACING);
    if (turn > now) await sleep(turn - now);
  }
}

function decode(body: Buffer, type: string): string {
  const declared =
    /charset=["']?([\w-]+)/i.exec(type)?.[1] ??
    /<meta[^>]+charset=["']?([\w-]+)/i.exec(
      body.subarray(0, 2048).toString("latin1"),
    )?.[1];
  try {
    return new TextDecoder(declared ?? "utf-8").decode(body);
  } catch {
    return new TextDecoder().decode(body);
  }
}
