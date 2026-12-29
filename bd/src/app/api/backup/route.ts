import { createReadStream } from "node:fs";
import { Readable } from "node:stream";
import { backups } from "@platform/backup.ts";
import { owner } from "@/data/owner";

/** The latest nightly copy, for an owner. */
export async function GET() {
  const { refused } = await owner();
  if (refused) return refused;
  const [latest] = await backups();
  if (!latest) return new Response("There is no copy yet.", { status: 404 });
  return new Response(
    Readable.toWeb(createReadStream(latest.file)) as ReadableStream,
    {
      headers: {
        "Content-Type": "application/gzip",
        "Content-Length": String(latest.bytes),
        "Content-Disposition": `attachment; filename="${latest.name}"`,
        "Cache-Control": "no-store",
      },
    },
  );
}
