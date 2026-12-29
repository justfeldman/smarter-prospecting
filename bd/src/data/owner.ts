import { headers } from "next/headers";
import type { Database } from "@platform/db.ts";
import { ApiError } from "@platform/errors.ts";
import { type Session, sessionOf } from "@platform/session.ts";
import { platform } from "@platform/setup.ts";

type Owner =
  | { refused: Response }
  | { refused?: undefined; database: Database; session: Session };

/** For routes that only an owner may use. Everybody else gets the answer in `refused`. */
export async function owner(): Promise<Owner> {
  const database = await platform();
  try {
    const session = await sessionOf(database, await headers());
    if (session.role === "owner") return { database, session };
    return {
      refused: Response.json(
        { error: "Only the owner can do this." },
        { status: 403 },
      ),
    };
  } catch (error) {
    if (error instanceof ApiError)
      return {
        refused: Response.json(
          { error: error.message },
          { status: error.status },
        ),
      };
    throw error;
  }
}
