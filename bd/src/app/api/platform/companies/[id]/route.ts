import { getCompany, updateCompany } from "@platform/companies.ts";
import { body, handle, idOf } from "@platform/http.ts";
import { CompanyUpdate } from "@platform/schemas.ts";

type Context = RouteContext<"/api/platform/companies/[id]">;

export const GET = (request: Request, { params }: Context) =>
  handle(request, async ({ pool, session }) =>
    getCompany(pool, session, idOf((await params).id)),
  );

export const PATCH = (request: Request, { params }: Context) =>
  handle(request, async ({ pool, session }) =>
    updateCompany(
      pool,
      session,
      idOf((await params).id),
      await body(request, CompanyUpdate),
    ),
  );
