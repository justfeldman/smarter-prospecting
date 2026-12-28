import { createContact, listContacts } from "@platform/contacts.ts";
import { body, handle, idOf } from "@platform/http.ts";
import { ContactCreate } from "@platform/schemas.ts";

type Context = RouteContext<"/api/platform/companies/[id]/contacts">;

export const GET = (request: Request, { params }: Context) =>
  handle(request, async ({ pool, session }) => ({
    items: await listContacts(pool, session, idOf((await params).id)),
  }));

export const POST = (request: Request, { params }: Context) =>
  handle(
    request,
    async ({ pool, session }) =>
      createContact(
        pool,
        session,
        idOf((await params).id),
        await body(request, ContactCreate),
      ),
    201,
  );
