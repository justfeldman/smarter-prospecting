/**
 * The mailbox that a user's emails go out from. Gmail works with an app password, which stays in the
 * vault of `connections`.
 */
import { createTransport } from "nodemailer";
import { forget, get, put } from "../connections/vault.ts";
import { OutlookError, outlookAddress, sendWithOutlook } from "./outlook.ts";
import type { Draft } from "./templates.ts";

type Account = { address: string; password: string };

/** What went wrong, in words to show the user. */
export class MailError extends Error {}

const read = (userId: string) => get<Account>(userId, "gmail");

/** The address that is connected, never the password. */
export const connectedAddress = async (
  userId: string,
): Promise<string | null> =>
  (await outlookAddress(userId)) ?? (await read(userId))?.address ?? null;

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
  userId: string,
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
  await put(userId, "gmail", account);
}

export const disconnect = (userId: string) => forget(userId, "gmail");

/** Sends one message to one person, through Outlook when that is connected. */
export async function sendMail(
  userId: string,
  to: string,
  { subject, body }: Draft,
  name: string,
): Promise<void> {
  if (await outlookAddress(userId))
    return sendWithOutlook(userId, to, { subject, body }).catch((error) => {
      throw error instanceof OutlookError
        ? new MailError(error.message)
        : error;
    });
  const account = await read(userId);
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
