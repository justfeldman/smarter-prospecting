/**
 * A user's Microsoft account, through Microsoft's own sign-in: mail, meetings, and one folder in OneDrive. The app
 * never sees the password. The permission it gets stays in the vault of `connections`.
 */
import { forget, get, put } from "../connections/vault.ts";
import type { Meeting } from "./meetings.ts";
import type { Message } from "./replies.ts";
import type { Draft } from "./templates.ts";

const LOGIN = () =>
  process.env.OUTLOOK_TEST_URL ??
  "https://login.microsoftonline.com/common/oauth2/v2.0";
const GRAPH = () =>
  process.env.OUTLOOK_TEST_URL ?? "https://graph.microsoft.com/v1.0";
// The calendar without the text of meetings, and OneDrive only in the app's own folder.
const SCOPE =
  "offline_access User.Read Mail.Read Mail.Send Calendars.ReadBasic Files.ReadWrite.AppFolder";
const PAGES = 20;

type Account = {
  clientId: string;
  address: string;
  refresh: string;
  /** Messages up to here were read. */
  readTo: string;
  /** When the copy in OneDrive was last written. */
  copiedAt?: string;
};

export class OutlookError extends Error {}

const read = (userId: string) => get<Account>(userId, "outlook");
const write = (userId: string, account: Account) =>
  put(userId, "outlook", account);

export const outlookAddress = async (userId: string): Promise<string | null> =>
  (await read(userId))?.address ?? null;
export const disconnectOutlook = (userId: string) => forget(userId, "outlook");

const unreachable = () =>
  new OutlookError(
    "Microsoft could not be reached. Check the internet connection and try again.",
  );

type Json = Record<string, unknown>;
async function post(path: string, form: Record<string, string>) {
  const response = await fetch(`${LOGIN()}/${path}`, {
    method: "POST",
    body: new URLSearchParams(form),
    signal: AbortSignal.timeout(20_000),
  }).catch(() => {
    throw unreachable();
  });
  return {
    ok: response.ok,
    json: (await response.json().catch(() => ({}))) as Json,
  };
}

/** What the user has to do: open the page and type the code. */
export type SignIn = { device: string; code: string; page: string };

export async function beginSignIn(clientId: string): Promise<SignIn> {
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(clientId))
    throw new OutlookError(
      "The application ID looks like 1234abcd-12ab-34cd-56ef-1234567890ab.",
    );
  const { ok, json } = await post("devicecode", {
    client_id: clientId,
    scope: SCOPE,
  });
  if (!ok)
    throw new OutlookError(
      "Microsoft did not accept that application ID. Check that public client flows are allowed for it.",
    );
  return {
    device: String(json.device_code),
    code: String(json.user_code),
    page: String(json.verification_uri),
  };
}

/** False while the user has not finished on Microsoft's page. */
export async function finishSignIn(
  userId: string,
  clientId: string,
  device: string,
): Promise<boolean> {
  const { ok, json } = await post("token", {
    grant_type: "urn:ietf:params:oauth:grant-type:device_code",
    client_id: clientId,
    device_code: device,
  });
  if (!ok) {
    if (json.error === "authorization_pending" || json.error === "slow_down")
      return false;
    throw new OutlookError(
      json.error === "expired_token"
        ? "The code has expired. Start again."
        : "Microsoft did not allow it. A work account may need its administrator’s approval.",
    );
  }
  const me = await graph(String(json.access_token), "/me");
  await write(userId, {
    clientId,
    address: String(me.mail ?? me.userPrincipalName),
    refresh: String(json.refresh_token),
    // Nothing from before is read.
    readTo: new Date().toISOString(),
  });
  return true;
}

async function access(userId: string, account: Account): Promise<string> {
  const { ok, json } = await post("token", {
    grant_type: "refresh_token",
    client_id: account.clientId,
    refresh_token: account.refresh,
    scope: SCOPE,
  });
  if (!ok)
    throw new OutlookError("Outlook has signed you out. Connect it again.");
  // Microsoft hands out a new one each time.
  if (json.refresh_token) {
    account.refresh = String(json.refresh_token);
    // Read again: something else may have changed meanwhile.
    const now = await read(userId);
    if (now) await write(userId, { ...now, refresh: account.refresh });
  }
  return String(json.access_token);
}

async function graph(
  token: string,
  path: string,
  body?: object | string,
): Promise<Json> {
  const response = await fetch(
    path.startsWith("http") ? path : GRAPH() + path,
    {
      // Text is the content of a file. Everything else is a question or an order.
      method: !body ? "GET" : typeof body === "string" ? "PUT" : "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body && {
          "Content-Type":
            typeof body === "string" ? "text/csv" : "application/json",
        }),
      },
      body: typeof body === "object" ? JSON.stringify(body) : body,
      signal: AbortSignal.timeout(30_000),
    },
  ).catch(() => {
    throw unreachable();
  });
  if (!response.ok)
    throw new OutlookError(
      response.status === 429
        ? "Outlook is busy. Try again in a few minutes."
        : "Outlook refused that. Connect it again if it keeps happening.",
    );
  return body ? {} : ((await response.json()) as Json);
}

export async function sendWithOutlook(
  userId: string,
  to: string,
  { subject, body }: Draft,
): Promise<void> {
  const account = await read(userId);
  if (!account) throw new OutlookError("Outlook is not connected.");
  await graph(await access(userId, account), "/me/sendMail", {
    message: {
      subject,
      body: { contentType: "Text", content: body },
      toRecipients: [{ emailAddress: { address: to } }],
    },
  });
}

/** Messages in the inbox since the last time, and a way to say that they were dealt with. */
export async function newMessages(userId: string): Promise<{
  messages: Message[];
  done: () => Promise<void>;
} | null> {
  const account = await read(userId);
  if (!account) return null;
  const token = await access(userId, account);
  const query = new URLSearchParams({
    $filter: `receivedDateTime gt ${account.readTo}`,
    $orderby: "receivedDateTime",
    $select: "from,subject,receivedDateTime,bodyPreview",
    $top: "50",
  });
  const messages: Message[] = [];
  let next: string | undefined = `/me/mailFolders/inbox/messages?${query}`;
  for (let page = 0; next && page < PAGES; page++) {
    const result: Json = await graph(token, next);
    for (const item of result.value as {
      from?: { emailAddress?: { address?: string } };
      subject?: string;
      receivedDateTime: string;
      bodyPreview?: string;
    }[])
      messages.push({
        from: item.from?.emailAddress?.address ?? "",
        subject: item.subject ?? "",
        text: item.bodyPreview ?? "",
        at: new Date(item.receivedDateTime).toISOString(),
      });
    next = result["@odata.nextLink"] as string | undefined;
    // Only Microsoft may be given the permission.
    if (next && new URL(next).origin !== new URL(GRAPH()).origin)
      next = undefined;
  }
  return {
    messages,
    done: async () => {
      const last = messages.at(-1)?.at;
      const now = await read(userId);
      if (last && now) await write(userId, { ...now, readTo: last });
    },
  };
}

/** Meetings of the next weeks and who is invited, or null when Outlook is not connected. */
export async function outlookMeetings(
  userId: string,
  from: Date,
  to: Date,
): Promise<Meeting[] | null> {
  const account = await read(userId);
  if (!account) return null;
  const query = new URLSearchParams({
    startDateTime: from.toISOString(),
    endDateTime: to.toISOString(),
    $select: "id,start,attendees,isCancelled",
    $top: "100",
  });
  const { value } = await graph(
    await access(userId, account),
    `/me/calendarView?${query}`,
  );
  return (
    value as {
      id: string;
      isCancelled?: boolean;
      start: { dateTime: string };
      attendees?: { emailAddress?: { address?: string } }[];
    }[]
  )
    .filter(({ isCancelled }) => !isCancelled)
    .map(({ id, start, attendees }) => ({
      id,
      // Microsoft answers in UTC, without saying so in the text.
      at: `${start.dateTime.slice(0, 19)}Z`,
      emails: (attendees ?? []).flatMap((a) => a.emailAddress?.address ?? []),
    }));
}

export const FILE = "Prospect Map pipeline.csv";

/** Replaces our file in the app's own folder in OneDrive, which Excel opens. */
export async function saveToOneDrive(
  userId: string,
  csv: string,
): Promise<void> {
  const account = await read(userId);
  if (!account) throw new OutlookError("Outlook is not connected.");
  await graph(
    await access(userId, account),
    `/me/drive/special/approot:/${encodeURIComponent(FILE)}:/content`,
    csv,
  );
  const now = await read(userId);
  if (now) await write(userId, { ...now, copiedAt: new Date().toISOString() });
}

export const copiedAt = async (userId: string): Promise<string | null> =>
  (await read(userId))?.copiedAt ?? null;
