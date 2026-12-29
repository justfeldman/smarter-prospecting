import { createWriteStream } from "node:fs";
import { mkdtemp, open, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { backUp } from "@platform/backup.ts";
import { bring } from "@platform/import.ts";
import { readProspectMapFile } from "@platform/prospect-map-file.ts";
import { owner } from "@/data/owner";

const LARGEST = 300 * 2 ** 20;
const SQLITE = "SQLite format 3\0";
let isBusy = false;

/** Adds the businesses and the work in a prospects.db file. What is here already stays as it is. */
export async function POST(request: Request) {
  const asked = await owner();
  if (asked.refused) return asked.refused;
  const { database, session } = asked;
  const no = (error: string, status = 400) =>
    Response.json({ error }, { status });
  if (!request.body) return no("Choose a file.");
  if (isBusy) return no("A file is being added already.", 409);
  isBusy = true;
  const folder = await mkdtemp(join(tmpdir(), "prospect-map-"));
  try {
    const file = join(folder, "prospects.db");
    let bytes = 0;
    await pipeline(
      Readable.fromWeb(
        request.body as import("node:stream/web").ReadableStream,
      ),
      new Transform({
        transform(chunk, _, done) {
          bytes += chunk.length;
          done(bytes > LARGEST ? new Error("too large") : null, chunk);
        },
      }),
      createWriteStream(file, { mode: 0o600 }),
    );
    const handle = await open(file);
    const { buffer } = await handle.read(Buffer.alloc(16), 0, 16, 0);
    await handle.close();
    if (buffer.toString("latin1") !== SQLITE)
      return no("That is not a prospects.db file.");
    const { added } = await bring(
      database,
      session.organizationId,
      readProspectMapFile(file),
    );
    // So that the next copy does not have to wait for the night.
    if (!process.env.PLATFORM_DATABASE_URL)
      void backUp(database).catch(console.error);
    return Response.json({ added });
  } catch (error) {
    console.error(error);
    return no("The file could not be added. Nothing was changed.", 422);
  } finally {
    isBusy = false;
    await rm(folder, { recursive: true, force: true });
  }
}
