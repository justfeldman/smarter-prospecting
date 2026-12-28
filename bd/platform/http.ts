/** What every platform route does: check the user, check the input, answer in one shape. */
import type pg from "pg";
import { z } from "zod";
import { NotConfigured, pool } from "./db.ts";
import { ApiError } from "./errors.ts";
import { type Session, sessionOf } from "./session.ts";

export type Call = { pool: pg.Pool; session: Session; request: Request };

export async function handle(
  request: Request,
  work: (call: Call) => Promise<unknown>,
  status = 200,
): Promise<Response> {
  try {
    const database = pool();
    const session = await sessionOf(database, request);
    return Response.json(await work({ pool: database, session, request }), {
      status,
    });
  } catch (error) {
    if (error instanceof ApiError)
      return failure(error.status, error.code, error.message, error.details);
    if (error instanceof z.ZodError)
      return failure(422, "invalid_input", "Some fields are not valid", {
        fields: error.issues.map(({ path, message }) => ({
          field: path.join("."),
          message,
        })),
      });
    if (error instanceof NotConfigured)
      return failure(
        503,
        "not_configured",
        "The platform database is not set up",
      );
    console.error(error);
    return failure(500, "fault", "Something went wrong");
  }
}

const failure = (
  status: number,
  code: string,
  message: string,
  details: Record<string, unknown> = {},
) => Response.json({ error: { code, message, ...details } }, { status });

export async function body<T extends z.ZodType>(
  request: Request,
  schema: T,
): Promise<z.output<T>> {
  // A form on another website cannot send this type without asking first.
  if (!request.headers.get("content-type")?.startsWith("application/json"))
    throw new ApiError(415, "not_json", "Send JSON");
  let value: unknown;
  try {
    value = await request.json();
  } catch {
    throw new ApiError(400, "not_json", "The JSON could not be read");
  }
  return schema.parse(value);
}

export const query = <T extends z.ZodType>(request: Request, schema: T) =>
  schema.parse(Object.fromEntries(new URL(request.url).searchParams));

/** An id from the address. Something that is no id belongs to nothing. */
export function idOf(value: string): string {
  if (!z.uuid().safeParse(value).success)
    throw new ApiError(404, "not_found", "This address does not exist");
  return value;
}
