import { createCompany, listCompanies } from "@platform/companies.ts";
import { body, handle, query } from "@platform/http.ts";
import { CompanyCreate, CompanyQuery } from "@platform/schemas.ts";

export const GET = (request: Request) =>
  handle(request, ({ pool, session }) =>
    listCompanies(pool, session, query(request, CompanyQuery)),
  );

export const POST = (request: Request) =>
  handle(
    request,
    async ({ pool, session }) =>
      createCompany(pool, session, await body(request, CompanyCreate)),
    201,
  );
