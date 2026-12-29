/** Services that work with a key: Calendly for meetings, Hunter and Apollo for people. */
import type { Meeting } from "../outreach/meetings.ts";
import { get, put } from "./vault.ts";

export class ServiceError extends Error {}

const HOSTS = {
  calendly: "https://api.calendly.com",
  hunter: "https://api.hunter.io/v2",
  apollo: "https://api.apollo.io/api/v1",
} as const;
export type KeyService = keyof typeof HOSTS;
export const LABELS: Record<KeyService, string> = {
  calendly: "Calendly",
  hunter: "Hunter",
  apollo: "Apollo",
};
export const isKeyService = (value: unknown): value is KeyService =>
  typeof value === "string" && Object.hasOwn(HOSTS, value);

type Json = Record<string, unknown>;
type Saved = { key: string; account: string; user?: string };

async function ask(
  service: KeyService,
  key: string,
  path: string,
  method: "GET" | "POST" = "GET",
): Promise<Json> {
  const label = LABELS[service];
  // A test names a server of its own.
  const host = process.env.SERVICES_TEST_URL ?? HOSTS[service];
  const response = await fetch(host + path, {
    method,
    headers: {
      Accept: "application/json",
      ...(service === "calendly"
        ? { Authorization: `Bearer ${key}` }
        : { "X-Api-Key": key }),
    },
    signal: AbortSignal.timeout(20_000),
  }).catch(() => {
    throw new ServiceError(`${label} could not be reached. Try again.`);
  });
  if (!response.ok)
    throw new ServiceError(
      response.status === 401
        ? `${label} did not accept that key.`
        : response.status === 403
          ? `${label} does not allow this with your key or plan.`
          : response.status === 429 || response.status === 402
            ? `${label} says that your limit is reached.`
            : response.status === 451
              ? `${label} may not share this person’s details.`
              : `${label} answered with an error (${response.status}).`,
    );
  return (await response.json()) as Json;
}

/** Tries the key once, then keeps it. */
export async function connectService(
  userId: string,
  service: KeyService,
  key: string,
): Promise<void> {
  if (!/^[\x21-\x7e]{8,2000}$/.test(key))
    throw new ServiceError("That does not look like a key.");
  const saved: Saved = { key, account: "your account" };
  if (service === "calendly") {
    const { resource } = (await ask(service, key, "/users/me")) as {
      resource: { uri: string; email: string };
    };
    saved.account = resource.email;
    saved.user = resource.uri;
  } else if (service === "hunter") {
    const { data } = (await ask(service, key, "/account")) as {
      data: { email: string };
    };
    saved.account = data.email;
  } else {
    // Apollo answers here for a wrong key too, and says so.
    const { is_logged_in } = await ask(service, key, "/auth/health");
    if (is_logged_in !== true)
      throw new ServiceError("Apollo did not accept that key.");
  }
  await put(userId, service, saved);
}

/** The account that is connected, never the key. */
export const serviceAccount = async (
  userId: string,
  service: KeyService,
): Promise<string | null> =>
  (await get<Saved>(userId, service))?.account ?? null;

/** Booked meetings and who booked them, or null when Calendly is not connected. */
export async function calendlyMeetings(
  userId: string,
  from: Date,
  to: Date,
): Promise<Meeting[] | null> {
  const saved = await get<Saved>(userId, "calendly");
  if (!saved?.user) return null;
  const query = new URLSearchParams({
    user: saved.user,
    status: "active",
    sort: "start_time:asc",
    min_start_time: from.toISOString(),
    max_start_time: to.toISOString(),
    count: "50",
  });
  const { collection } = (await ask(
    "calendly",
    saved.key,
    `/scheduled_events?${query}`,
  )) as { collection: { uri: string; start_time: string }[] };
  const meetings: Meeting[] = [];
  for (const { uri, start_time } of collection) {
    const id = uri.split("/").at(-1)!;
    const invitees = (await ask(
      "calendly",
      saved.key,
      `/scheduled_events/${encodeURIComponent(id)}/invitees?status=active&count=50`,
    )) as { collection: { email: string }[] };
    meetings.push({
      id,
      at: start_time,
      emails: invitees.collection.map(({ email }) => email),
    });
  }
  return meetings;
}

export type FoundPerson = {
  source: "hunter" | "apollo";
  name: string;
  title: string | null;
  email: string | null;
  /** A public page that shows the address. Without one it was worked out or bought. */
  page: string | null;
  /** Apollo's id of somebody whose full name costs a credit. */
  id: string | null;
};

const SENIOR = [
  "owner",
  "founder",
  "c_suite",
  "partner",
  "vp",
  "head",
  "director",
  "manager",
];

/** Asks the connected services who runs this website's company. */
export async function findPeople(
  userId: string,
  site: string,
): Promise<FoundPerson[]> {
  const hunter = await get<Saved>(userId, "hunter");
  const apollo = await get<Saved>(userId, "apollo");
  if (!hunter && !apollo)
    throw new ServiceError(
      "Connect Hunter or Apollo first, under Connections.",
    );
  const found: FoundPerson[] = [];
  if (hunter) {
    const { data } = (await ask(
      "hunter",
      hunter.key,
      `/domain-search?${new URLSearchParams({ domain: site, type: "personal", limit: "10" })}`,
    )) as {
      data: {
        emails: {
          value: string;
          first_name: string | null;
          last_name: string | null;
          position: string | null;
          provenance?: string;
          sources?: { uri: string; still_on_page?: boolean }[];
        }[];
      };
    };
    for (const person of data.emails) {
      const name = [person.first_name, person.last_name]
        .filter(Boolean)
        .join(" ");
      if (!person.first_name || !person.last_name) continue;
      const page = person.sources?.find(
        ({ uri, still_on_page }) =>
          still_on_page !== false && /^https?:\/\//.test(uri),
      );
      found.push({
        source: "hunter",
        name,
        title: person.position,
        email: person.value.toLowerCase(),
        page:
          person.provenance === undefined || person.provenance === "found"
            ? (page?.uri ?? null)
            : null,
        id: null,
      });
    }
  }
  if (apollo) {
    const query = new URLSearchParams({ per_page: "10" });
    query.append("q_organization_domains_list[]", site);
    for (const level of SENIOR) query.append("person_seniorities[]", level);
    const { people } = (await ask(
      "apollo",
      apollo.key,
      `/mixed_people/api_search?${query}`,
      "POST",
    )) as {
      people: {
        id: string;
        first_name: string;
        last_name_obfuscated?: string;
        title: string | null;
      }[];
    };
    for (const { id, first_name, last_name_obfuscated, title } of people)
      found.push({
        source: "apollo",
        name: `${first_name} ${last_name_obfuscated ?? ""}`.trim(),
        title,
        email: null,
        page: null,
        id,
      });
  }
  return found;
}

/** Buys the full name and work address of one person. Costs Apollo credits. */
export async function reveal(userId: string, id: string): Promise<FoundPerson> {
  const apollo = await get<Saved>(userId, "apollo");
  if (!apollo) throw new ServiceError("Apollo is not connected.");
  const { person } = (await ask(
    "apollo",
    apollo.key,
    `/people/match?${new URLSearchParams({ id })}`,
    "POST",
  )) as {
    person: {
      first_name: string;
      last_name: string;
      title: string | null;
      email: string | null;
      email_status: string | null;
    } | null;
  };
  if (!person) throw new ServiceError("Apollo no longer knows this person.");
  return {
    source: "apollo",
    name: `${person.first_name} ${person.last_name}`,
    title: person.title,
    // Anything but verified is a guess.
    email:
      person.email_status === "verified"
        ? (person.email?.toLowerCase() ?? null)
        : null,
    page: null,
    id: null,
  };
}
