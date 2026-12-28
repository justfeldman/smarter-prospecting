import { store } from "@/data/store";

export async function GET(
  _: Request,
  { params }: RouteContext<"/api/companies/[id]">,
) {
  const record = await (await store()).record((await params).id);
  return record
    ? Response.json(record)
    : Response.json({ error: "not found" }, { status: 404 });
}
