import { updateContact } from "@platform/contacts.ts";
import { body, handle, idOf } from "@platform/http.ts";
import { ContactUpdate } from "@platform/schemas.ts";

export const PATCH = (
  request: Request,
  { params }: RouteContext<"/api/platform/contacts/[id]">,
) =>
  handle(request, async ({ pool, session }) =>
    updateContact(
      pool,
      session,
      idOf((await params).id),
      await body(request, ContactUpdate),
    ),
  );
