import { body, handle, idOf } from "@platform/http.ts";
import { addEntry } from "@platform/prospect-lists.ts";
import { EntryInput } from "@platform/schemas.ts";

export const POST = (
  request: Request,
  { params }: RouteContext<"/api/platform/prospect-lists/[id]/entries">,
) =>
  handle(
    request,
    async ({ pool, session }) =>
      addEntry(
        pool,
        session,
        idOf((await params).id),
        await body(request, EntryInput),
      ),
    201,
  );
