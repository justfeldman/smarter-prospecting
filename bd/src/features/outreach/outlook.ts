/**
 * An Outlook mailbox, through Microsoft's own sign-in. The app never sees the password. The permission it gets is
 * kept in one file on this computer that only its user can read, never in the database, a log or the browser.
 */
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Message } from "./replies.ts";
import type { Draft } from "./templates.ts";

const LOGIN = () =>
  process.env.OUTLOOK_TEST_URL ??
  "https://login.microsoftonline.com/common/oauth2/v2.0";
const GRAPH = () =>
  process.env.OUTLOOK_TEST_URL ?? "https://graph.microsoft.com/v1.0";
const SCOPE = "offline_access User.Read Mail.Read Mail.Send";
const PAGES = 20;

type Account = {
  clientId: string;
  address: string;
  refresh: string;
  /** Messages up to here were read. */
  readTo: string;
};

export class OutlookError extends Error {}

const folder = () => process.env.MAIL_DATA ?? join(process.cwd(), "data");
const file = () => join(folder(), "outlook-account.json");

async function read(): Promise<Account | null> {
  try {
    return JSON.parse(await readFile(file(), "utf8")) as Account;
  } catch {
    return null;
  }
}

async function write(account: Account): Promise<void> {
  await mkdir(folder(), { recursive: true });
  await writeFile(file(), JSON.stringify(account), { mode: 0o600 });
}

export const outlookAddress = async (): Promise<string | null> =>
  (await read())?.address ?? null;
export const disconnectOutlook = () => rm(file(), { force: true });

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
  await write({
    clientId,
    address: String(me.mail ?? me.userPrincipalName),
    refresh: String(json.refresh_token),
    // Nothing from before is read.
    readTo: new Date().toISOString(),
  });
  return true;
}

async function access(account: Account): Promise<string> {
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
    await write(account);
  }
  return String(json.access_token);
}

async function graph(
  token: string,
  path: string,
  body?: object,
): Promise<Json> {
  const response = await fetch(
    path.startsWith("http") ? path : GRAPH() + path,
    {
      method: body ? "POST" : "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body && { "Content-Type": "application/json" }),
      },
      body: body && JSON.stringify(body),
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
  to: string,
  { subject, body }: Draft,
): Promise<void> {
  const account = await read();
  if (!account) throw new OutlookError("Outlook is not connected.");
  await graph(await access(account), "/me/sendMail", {
    message: {
      subject,
      body: { contentType: "Text", content: body },
      toRecipients: [{ emailAddress: { address: to } }],
    },
  });
}

/** Messages in the inbox since the last time, and a way to say that they were dealt with. */
export async function newMessages(): Promise<{
  messages: Message[];
  done: () => Promise<void>;
} | null> {
  const account = await read();
  if (!account) return null;
  const token = await access(account);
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
      const now = await read();
      if (last && now) await write({ ...now, readTo: last });
    },
  };
}
