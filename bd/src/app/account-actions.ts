"use server";

import { refresh } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  findInvitation,
  invite,
  join,
  makeFirstAccount,
  removeMember,
  signIn,
  signOut,
} from "@platform/accounts.ts";
import { ApiError } from "@platform/errors.ts";
import { appUrl, checkAddress, COOKIE } from "@platform/session.ts";
import { platform } from "@platform/setup.ts";
import { headers } from "next/headers";
import { workspace } from "@/data/store";
import { forgetAll } from "@/features/connections/vault";

export type Answer = { error?: string };

const field = (form: FormData, name: string) =>
  String(form.get(name) ?? "").slice(0, 300);
const accountIn = (form: FormData) => ({
  name: field(form, "name"),
  email: field(form, "email"),
  password: field(form, "password"),
});

/** The browser keeps the secret where no page's code can read it. */
async function keep(token: string): Promise<void> {
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: appUrl()?.protocol === "https:",
    path: "/",
    maxAge: 60 * 86_400,
  });
}

function said(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  console.error(error);
  return "That did not work. Try again.";
}

/** Runs something that signs in, then opens the first page: on a phone, what is close by. */
async function enter(work: () => Promise<string>): Promise<Answer> {
  try {
    checkAddress(await headers());
    await keep(await work());
  } catch (error) {
    return { error: said(error) };
  }
  const isPhone = /\bMobile\b/.test((await headers()).get("user-agent") ?? "");
  redirect(isPhone ? "/near" : "/");
}

export async function enterAccount(form: FormData): Promise<Answer> {
  return enter(async () =>
    signIn(await platform(), field(form, "email"), field(form, "password")),
  );
}

export async function createFirstAccount(form: FormData): Promise<Answer> {
  const { database, session } = await workspace();
  return enter(() => makeFirstAccount(database, session, accountIn(form)));
}

export async function useInvitation(
  token: string,
  form: FormData,
): Promise<Answer> {
  return enter(async () =>
    join(await platform(), String(token), accountIn(form)),
  );
}

export async function leaveAccount(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await signOut(await platform(), token);
  jar.delete(COOKIE);
  redirect("/sign-in");
}

/** A link for somebody new, or a new password for a member. The app does not send it. */
export async function makeLink(
  person: { name: string } | { userId: string },
): Promise<{ link?: string } & Answer> {
  try {
    const { database, session } = await workspace();
    const token = await invite(
      database,
      session,
      "userId" in person
        ? { userId: String(person.userId) }
        : { name: String(person.name).slice(0, 100) },
    );
    const found = await findInvitation(database, token);
    if (!found) return { error: "That did not work. Try again." };
    const home =
      appUrl()?.origin ?? `http://${(await headers()).get("host") ?? ""}`;
    return { link: `${home}/join/${token}` };
  } catch (error) {
    return { error: said(error) };
  }
}

export async function removePerson(userId: string): Promise<Answer> {
  const { database, session } = await workspace();
  try {
    await removeMember(database, session, String(userId));
    await forgetAll(String(userId));
  } catch (error) {
    return { error: said(error) };
  }
  refresh();
  return {};
}
