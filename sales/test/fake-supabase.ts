/**
 * A small stand-in for Supabase, for tests and for trying the board without an account. It answers what the page
 * asks, and runs supabase/schema.sql on a real PostgreSQL in memory, so the database rules are the real ones.
 */
import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { PGlite, types } from "@electric-sql/pglite";

const AUTH = `
  create role anon; create role authenticated;
  create schema auth; grant usage on schema auth, public to anon, authenticated;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text unique, password text);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.uid', true), '')::uuid $$;
  grant execute on function auth.uid() to anon, authenticated;`;

export const PASSWORD = "just for trying";

export async function openDatabase(): Promise<PGlite> {
  const db = await PGlite.create({
    // Supabase sends a date as it is written: 2027-01-03.
    parsers: { [types.DATE]: (value: string) => value },
  });
  await db.exec(AUTH);
  await db.exec(
    readFileSync(new URL("../supabase/schema.sql", import.meta.url), "utf8"),
  );
  for (const name of ["Robin", "Sam"])
    await db.query(
      "with u as (insert into auth.users (email, password) values ($1, $2) returning id) insert into public.team select id, $3 from u",
      [`${name.toLowerCase()}@sales.example`, PASSWORD, name],
    );
  await db.query(
    "insert into auth.users (email, password) values ('stranger@sales.example', $1)",
    [PASSWORD],
  );
  return db;
}

/** Runs one statement the way Supabase does: as that person, with the rules on. */
export const runAs = <T>(
  db: PGlite,
  uid: string | null,
  sql: string,
  values: unknown[] = [],
) =>
  db.transaction(async (tx) => {
    await tx.query("select set_config('request.uid', $1, true)", [uid ?? ""]);
    await tx.exec(`set local role ${uid ? "authenticated" : "anon"}`);
    return (await tx.query<T>(sql, values)).rows;
  });

const part = (value: object) =>
  Buffer.from(JSON.stringify(value)).toString("base64url");
const uidOf = (header = "") => {
  try {
    return JSON.parse(Buffer.from(header.split(".")[1], "base64url").toString())
      .sub as string;
  } catch {
    return null;
  }
};
const quoted = (name: string) => {
  if (!/^[a-z_]+$/.test(name)) throw Error("Not a column");
  return `"${name}"`;
};

export async function serve(
  db: PGlite,
  port = 0,
): Promise<{ url: string; server: Server }> {
  const server = createServer(async (request, response) => {
    const send = (status: number, body?: unknown) => {
      response.writeHead(status, {
        "content-type": "application/json",
        "access-control-allow-origin": "*",
        "access-control-allow-headers": "*, authorization",
        "access-control-allow-methods": "*",
      });
      response.end(body === undefined ? "" : JSON.stringify(body));
    };
    if (request.method === "OPTIONS") return send(200);
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk);
    const { pathname, searchParams: asked } = new URL(
      request.url!,
      "http://local",
    );
    const uid = uidOf(request.headers.authorization);
    try {
      const body = chunks.length
        ? JSON.parse(Buffer.concat(chunks).toString())
        : null;
      if (pathname === "/auth/v1/token") {
        const {
          rows: [user],
        } = await db.query<{ id: string; email: string }>(
          "select id, email from auth.users where email = $1 and password = $2",
          [body.email, body.password],
        );
        if (!user)
          return send(400, {
            code: 400,
            error_code: "invalid_credentials",
            msg: "Invalid login credentials",
          });
        const exp = Math.floor(Date.now() / 1000) + 36_000;
        return send(200, {
          access_token: `${part({ alg: "none" })}.${part({ sub: user.id, exp, role: "authenticated" })}.x`,
          token_type: "bearer",
          expires_in: 36_000,
          expires_at: exp,
          refresh_token: "x",
          user: { ...user, aud: "authenticated" },
        });
      }
      if (pathname === "/auth/v1/user") {
        await db.query("update auth.users set password = $1 where id = $2", [
          body.password,
          uid,
        ]);
        return send(200, { id: uid });
      }
      if (pathname.startsWith("/auth/")) return send(204);

      const table = quoted(pathname.replace("/rest/v1/", ""));
      const all = (rows: unknown[]) => send(200, rows);
      if (request.method === "GET")
        return all(
          await runAs(
            db,
            uid,
            `select * from ${table} order by 1 limit $1 offset $2`,
            [asked.get("limit") ?? 1000, asked.get("offset") ?? 0],
          ),
        );
      const rows: Record<string, unknown>[] = [body].flat();
      const columns = [...new Set(rows.flatMap((row) => Object.keys(row)))];
      const value = (v: unknown) =>
        v && typeof v === "object" ? JSON.stringify(v) : (v ?? null);
      if (request.method === "POST") {
        const values = rows.flatMap((row) =>
          columns.map((column) => value(row[column])),
        );
        const places = rows.map(
          (_, r) =>
            `(${columns.map((_, c) => `$${r * columns.length + c + 1}`)})`,
        );
        return all(
          await runAs(
            db,
            uid,
            `insert into ${table} (${columns.map(quoted)}) values ${places} on conflict (${quoted(asked.get("on_conflict")!)}) do nothing returning *`,
            values,
          ),
        );
      }
      const set = columns.map((column, i) => `${quoted(column)} = $${i + 2}`);
      return all(
        await runAs(
          db,
          uid,
          `update ${table} set ${set} where id = $1 returning *`,
          [
            asked.get("id")!.replace("eq.", ""),
            ...columns.map((column) => value(body[column])),
          ],
        ),
      );
    } catch (error) {
      send(400, { message: (error as Error).message });
    }
  });
  await new Promise<void>((done) => server.listen(port, "127.0.0.1", done));
  return {
    url: `http://127.0.0.1:${(server.address() as { port: number }).port}`,
    server,
  };
}
