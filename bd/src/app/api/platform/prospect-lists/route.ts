import { body, handle, query } from "@platform/http.ts";
import { createList, getDailyList } from "@platform/prospect-lists.ts";
import { ListCreate } from "@platform/schemas.ts";
import { z } from "zod";

const Day = z.strictObject({ date: z.iso.date() });

export const GET = (request: Request) =>
  handle(request, ({ pool, session }) =>
    getDailyList(pool, session, query(request, Day).date),
  );

export const POST = (request: Request) =>
  handle(request, async ({ pool, session }) =>
    createList(pool, session, await body(request, ListCreate)),
  );
