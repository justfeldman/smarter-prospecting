import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

export type Migration = { version: string; up: string; down: string };

/** The SQL files, oldest first. The app and the commands both run in the app's folder. */
export function migrations(): Migration[] {
  const folder = resolve(/* turbopackIgnore: true */ "platform/migrations");
  const read = (file: string) =>
    readFileSync(/* turbopackIgnore: true */ `${folder}/${file}`, "utf8");
  return readdirSync(/* turbopackIgnore: true */ folder)
    .filter((file) => file.endsWith(".up.sql"))
    .sort()
    .map((file) => ({
      version: file.replace(".up.sql", ""),
      up: read(file),
      down: read(file.replace(".up.", ".down.")),
    }));
}
