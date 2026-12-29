/**
 * What each user connected: passwords, keys and permissions. Each is one file on the computer that runs
 * the app, which only its user can read. None is ever in the database, a log or anything sent to the browser.
 */
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

export type Service = "gmail" | "outlook" | "calendly" | "hunter" | "apollo";

const root = () =>
  process.env.MAIL_DATA ??
  join(/* turbopackIgnore: true */ process.cwd(), "data");
const folder = (userId: string) => {
  if (!/^[\w-]+$/.test(userId)) throw new Error("Not a user");
  return join(/* turbopackIgnore: true */ root(), "connections", userId);
};
const file = (userId: string, service: Service) =>
  join(folder(userId), `${service}.json`);

export async function get<T>(
  userId: string,
  service: Service,
): Promise<T | null> {
  try {
    return JSON.parse(await readFile(file(userId, service), "utf8")) as T;
  } catch {
    return null;
  }
}

export async function put(
  userId: string,
  service: Service,
  value: object,
): Promise<void> {
  await mkdir(folder(userId), { recursive: true, mode: 0o700 });
  // Written beside it first, so that a crash halfway cannot lose what was there.
  const temporary = `${file(userId, service)}.new`;
  await writeFile(temporary, JSON.stringify(value), { mode: 0o600 });
  await rename(temporary, file(userId, service));
}

export const forget = (userId: string, service: Service) =>
  rm(file(userId, service), { force: true });

/** For somebody who is no longer a member. */
export const forgetAll = (userId: string) =>
  rm(folder(userId), { recursive: true, force: true });

/** Before accounts there was one mailbox for the app. It belongs to the first user. */
export async function adoptOldFiles(userId: string): Promise<void> {
  for (const [name, service] of [
    ["email-account.json", "gmail"],
    ["outlook-account.json", "outlook"],
  ] as const) {
    if (await get(userId, service)) continue;
    await mkdir(folder(userId), { recursive: true, mode: 0o700 });
    await rename(
      join(/* turbopackIgnore: true */ root(), name),
      file(userId, service),
    ).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") throw error;
    });
  }
}
