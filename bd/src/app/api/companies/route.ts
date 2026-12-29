import type { Company } from "@/data/model";
import { fetchDirectory } from "@/data/directory";
import { store } from "@/data/store";
import { type Country, isCountry, openOrder } from "@/lib/countries";

export type CompaniesResponse = { companies: Company[]; readAt: string | null };

const MONTH = 30 * 24 * 60 * 60 * 1000;
const reading = new Map<Country, Promise<void>>();

export async function GET(request: Request) {
  const country = new URL(request.url).searchParams.get("country") ?? "CA";
  if (!isCountry(country))
    return Response.json({ error: "unknown_country" }, { status: 400 });
  const saved = await store();
  const readAt = await saved.readAt(country);
  // A country that is opened region by region is read by the engine.
  if (
    !openOrder(country).length &&
    (!readAt || Date.now() - Date.parse(readAt) > MONTH)
  ) {
    // Two open tabs share one download.
    if (!reading.has(country))
      reading.set(
        country,
        fetchDirectory(country)
          .then((listings) => saved.replaceDirectory(listings, new Date()))
          .finally(() => reading.delete(country)),
      );
    try {
      await reading.get(country);
    } catch (error) {
      console.error(error);
      // An older copy is better than nothing; the page shows its date.
      if (!readAt)
        return Response.json({ error: "unavailable" }, { status: 503 });
    }
  }
  return Response.json({
    companies: await saved.companies(country),
    readAt: await saved.readAt(country),
  });
}
