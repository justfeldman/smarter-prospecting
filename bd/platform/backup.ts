/**
 * A nightly copy of the database inside the app, as one file that can be downloaded. The keys of people's mailboxes
 * are not in it. A database on a server has backups of its own.
 */
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readdir, rename, rm, stat } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { promisify } from "node:util";
import { type Database, EMBEDDED } from "./db.ts";

const KEPT = 3;
const DAY = 86_400_000;
const NAME = /^prospect-map-\d{4}-\d\d-\d\dT\d{6}\.tar\.gz$/;
const run = promisify(execFile);

export type Backup = { file: string; name: string; bytes: number; at: string };

const place = () =>
  resolve(/* turbopackIgnore: true */ process.env.PLATFORM_DATA ?? EMBEDDED);
const folderOf = (data: string) =>
  join(/* turbopackIgnore: true */ dirname(data), "backups");

/** Newest first. */
export async function backups(data = place()): Promise<Backup[]> {
  const folder = folderOf(data);
  if (!existsSync(/* turbopackIgnore: true */ folder)) return [];
  const names = (await readdir(folder)).filter((name) => NAME.test(name));
  return Promise.all(
    names
      .sort()
      .reverse()
      .map(async (name) => {
        const file = join(/* turbopackIgnore: true */ folder, name);
        const { size, mtime } = await stat(file);
        return { file, name, bytes: size, at: mtime.toISOString() };
      }),
  );
}

/** Everybody else waits while the files are read, so that they belong together. */
export async function backUp(
  database: Database,
  data = place(),
): Promise<Backup> {
  const folder = folderOf(data);
  await mkdir(folder, { recursive: true, mode: 0o700 });
  const moment = new Date().toISOString().slice(0, 19).replace(/:/g, "");
  const file = join(
    /* turbopackIgnore: true */ folder,
    `prospect-map-${moment}.tar.gz`,
  );
  const unfinished = `${file}.new`;
  try {
    await database.transaction(async (db) => {
      await db.query("CHECKPOINT");
      await run("tar", [
        "-czf",
        unfinished,
        "-C",
        dirname(data),
        basename(data),
      ]);
    });
    await rename(unfinished, file);
  } catch (error) {
    await rm(unfinished, { force: true });
    throw error;
  }
  const all = await backups(data);
  for (const old of all.slice(KEPT)) await rm(old.file);
  return all[0];
}

/** Once a day, at night. After a day without one, at any hour. */
export function isBackupDue(latest: string | undefined, now: Date): boolean {
  const age = latest ? now.getTime() - Date.parse(latest) : Infinity;
  const isNight = now.getHours() >= 2 && now.getHours() < 5;
  return age > (isNight ? DAY / 2 : 1.5 * DAY);
}

/** Only for a copy that others use, whose files nobody can reach to copy them. */
export async function backUpWhenDue(database: Database): Promise<void> {
  if (process.env.PLATFORM_DATABASE_URL) return;
  const [latest] = await backups();
  if (isBackupDue(latest?.at, new Date())) await backUp(database);
}
