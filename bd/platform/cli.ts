/**
 * The platform's commands. Close the app first when its database is inside it.
 *
 *   up | down [--delete-data] | status | seed | growth | import <prospects.db> | link
 */
import { connect } from "./db.ts";
import { growth } from "./growth.ts";
import { bring } from "./import.ts";
import { down, status, up } from "./migrate.ts";
import { readProspectMapFile } from "./prospect-map-file.ts";
import { seed } from "./seed.ts";
import { invite } from "./accounts.ts";
import { appUrl } from "./session.ts";
import { ensureSession } from "./setup.ts";

const [command, argument] = process.argv.slice(2);
const list = (names: string[]) => names.join(", ") || "nothing new";
const database = await connect().catch((error: Error) => {
  console.error(error.message);
  process.exit(1);
});
try {
  if (["seed", "growth", "import", "link"].includes(command))
    await up(database);
  switch (command) {
    case "up":
      console.log("Applied:", list(await up(database)));
      break;
    case "down":
      console.log(
        "Taken back:",
        list(await down(database, argument === "--delete-data")),
      );
      break;
    case "status":
      console.log((await status(database)).join("\n"));
      break;
    case "seed":
      await seed(database);
      console.log("Sample organization is ready");
      break;
    case "growth":
      await growth(database);
      break;
    case "import": {
      if (!argument)
        throw new Error("Name the file, such as data/prospects.db");
      const session = await ensureSession(database);
      const { added } = await bring(
        database,
        session.organizationId,
        readProspectMapFile(argument),
      );
      console.log(`${added} new companies`);
      break;
    }
    case "link": {
      // For the first owner on a server, and for an owner who forgot the password.
      const session = await ensureSession(database);
      const token = await invite(database, session, session);
      const home = appUrl()?.origin ?? "http://localhost:3100";
      console.log(`${home}/join/${token}`);
      console.log("It works once, for seven days. Give it to nobody else.");
      break;
    }
    default:
      throw new Error("Use up, down, status, seed, growth, import or link");
  }
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 1;
} finally {
  await database.end();
}
