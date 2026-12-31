/** Only somebody on the team may use the reader. Supabase decides, with the person's own sign-in. */
export const settings = () => ({
  url: (process.env.SUPABASE_URL ?? "").replace(/\/+$/, ""),
  key: process.env.SUPABASE_PUBLISHABLE_KEY ?? "",
});

export const say = (error: string, status: number) =>
  Response.json({ error }, { status });

/** Null when they may go on, or else the answer to give. */
export async function refuse(request: Request): Promise<Response | null> {
  const { url, key } = settings();
  if (!url || !key) return say("The database is not connected yet.", 503);
  const pass = /^Bearer ([\w.-]+)$/.exec(
    request.headers.get("authorization") ?? "",
  )?.[1];
  if (!pass) return say("Sign in first.", 401);
  try {
    const answer = await fetch(`${url}/rest/v1/team?select=name&limit=1`, {
      headers: { apikey: key, authorization: `Bearer ${pass}` },
      signal: AbortSignal.timeout(8_000),
      cache: "no-store",
    });
    if (answer.status === 401) return say("Sign in again.", 401);
    if (!answer.ok) return say("The database did not answer. Try again.", 502);
    return ((await answer.json()) as unknown[]).length
      ? null
      : say("You are not on the team yet.", 403);
  } catch {
    return say("The database did not answer. Try again.", 502);
  }
}
