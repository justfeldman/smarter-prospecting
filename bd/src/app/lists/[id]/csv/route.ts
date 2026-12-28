import { callListCsv } from "@/features/companies/csv";
import { store } from "@/data/store";

export async function GET(
  _: Request,
  { params }: RouteContext<"/lists/[id]/csv">,
) {
  const found = store().list(Number((await params).id));
  if (!found) return new Response("Not found", { status: 404 });
  const name = encodeURIComponent(`${found.list.name}.csv`);
  return new Response(
    callListCsv(found.companies, store().summaries(), store().fits()),
    {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="call-list.csv"; filename*=UTF-8''${name}`,
      },
    },
  );
}
