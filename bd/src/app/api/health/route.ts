import { platform } from "@platform/setup.ts";

/** For the host: whether the app and its database answer. It says nothing else. */
export async function GET() {
  try {
    await (await platform()).query("SELECT 1");
    return Response.json({ ok: true });
  } catch (error) {
    console.error(error);
    return Response.json({ ok: false }, { status: 503 });
  }
}
