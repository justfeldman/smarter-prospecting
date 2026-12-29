/**
 * The Gmail account that emails go out from. Its app password stays in one file on this computer,
 * which only its user can read. It is never in the database, a log or anything sent to the browser.
 */
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createTransport } from "nodemailer";
import { OutlookError, outlookAddress, sendWithOutlook } from "./outlook.ts";
import type { Draft } from "./templates.ts";

type Account = { address: string; password: string };

const folder = () => process.env.MAIL_DATA ?? join(process.cwd(), "data");
const file = () => join(folder(), "email-account.json");

/** What went wrong, in words to show the user. */
export class MailError extends Error {}

async function read(): Promise<Account | null> {
  try {
    return JSON.parse(await readFile(file(), "utf8")) as Account;
  } catch {
    return null;
  }
}

/** The address that is connected, never the password. */
export const connectedAddress = async (): Promise<string | null> =>
  (await outlookAddress()) ?? (await read())?.address ?? null;

const open = ({ address, password }: Account) =>
  createTransport({
    // A test names a server of its own.
    ...(process.env.MAIL_TEST_PORT
      ? { host: "127.0.0.1", port: Number(process.env.MAIL_TEST_PORT) }
      : { host: "smtp.gmail.com", port: 465, secure: true }),
    auth: { user: address, pass: password },
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 30_000,
  });

const explain = (error: unknown) =>
  new MailError(
    (error as { code?: string }).code === "EAUTH"
      ? "Gmail did not accept that address and app password."
      : "Gmail could not be reached. Check the internet connection and try again.",
  );

/** Signs in once to see that it works, then keeps the account. */
export async function connect(
  address: string,
  appPassword: string,
): Promise<void> {
  // Google shows the sixteen letters in four groups.
  const account = { address, password: appPassword.replace(/\s/g, "") };
  if (!/^[^\s@<>,;]+@[^\s@<>,;]+\.[a-z]{2,}$/i.test(address))
    throw new MailError("That is not an email address.");
  if (!/^[a-z]{16}$/i.test(account.password))
    throw new MailError(
      "An app password is 16 letters. Your normal Gmail password does not work here.",
    );
  try {
    await open(account).verify();
  } catch (error) {
    throw explain(error);
  }
  await mkdir(folder(), { recursive: true });
  await writeFile(file(), JSON.stringify(account), { mode: 0o600 });
}

export const disconnect = () => rm(file(), { force: true });

/** Sends one message to one person, through Outlook when that is connected. */
export async function sendMail(
  to: string,
  { subject, body }: Draft,
  name: string,
): Promise<void> {
  if (await outlookAddress())
    return sendWithOutlook(to, { subject, body }).catch((error) => {
      throw error instanceof OutlookError
        ? new MailError(error.message)
        : error;
    });
  const account = await read();
  if (!account) throw new MailError("No email account is connected.");
  try {
    await open(account).sendMail({
      from: { name, address: account.address },
      to: { name: "", address: to },
      subject,
      text: body,
      headers: {
        "List-Unsubscribe": `<mailto:${account.address}?subject=unsubscribe>`,
      },
    });
  } catch (error) {
    throw explain(error);
  }
}
