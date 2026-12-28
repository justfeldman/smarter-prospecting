import { body, handle, idOf } from "@platform/http.ts";
import { removeEntry, updateEntry } from "@platform/prospect-lists.ts";
import { EntryUpdate } from "@platform/schemas.ts";

type Context =
  RouteContext<"/api/platform/prospect-lists/[id]/entries/[companyId]">;

export const PATCH = (request: Request, { params }: Context) =>
  handle(request, async ({ pool, session }) => {
    const { id, companyId } = await params;
    return updateEntry(
      pool,
      session,
      idOf(id),
      idOf(companyId),
      await body(request, EntryUpdate),
    );
  });

export const DELETE = (request: Request, { params }: Context) =>
  handle(request, async ({ pool, session }) => {
    const { id, companyId } = await params;
    return removeEntry(pool, session, idOf(id), idOf(companyId));
  });
