import { callListCsv } from "@/features/companies/csv";
import { store } from "@/data/store";
import { isCountry } from "@/lib/countries";

/** One region's businesses as a table, such as /regions/AU-NSW/csv. */
export async function GET(
  _: Request,
  { params }: RouteContext<"/regions/[area]/csv">,
) {
  const [country, region] = (await params).area.split("-");
  if (!isCountry(country)) return new Response("Not found", { status: 404 });
  const saved = await store();
  const companies = (await saved.companies(country)).filter(
    ({ province }) => province === region,
  );
  if (!companies.length) return new Response("Not found", { status: 404 });
  return new Response(
    callListCsv(companies, await saved.summaries(), await saved.fits()),
    {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${country}-${companies[0].province}.csv"`,
      },
    },
  );
}
