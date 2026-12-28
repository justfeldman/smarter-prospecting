import type { Company } from "@/data/model";
import { fetchDirectory } from "@/data/directory";
import { store } from "@/data/store";

export type CompaniesResponse = { companies: Company[]; readAt: string };

const MONTH = 30 * 24 * 60 * 60 * 1000;
let reading: Promise<void> | null = null;

export async function GET() {
  const saved = await store();
  const readAt = await saved.readAt();
  if (!readAt || Date.now() - Date.parse(readAt) > MONTH) {
    // Two open tabs share one download.
    reading ??= fetchDirectory()
      .then((listings) => saved.replaceDirectory(listings, new Date()))
      .finally(() => (reading = null));
    try {
      await reading;
    } catch (error) {
      console.error(error);
      // An older copy is better than nothing; the page shows its date.
      if (!readAt)
        return Response.json({ error: "unavailable" }, { status: 503 });
    }
  }
  return Response.json({
    companies: await saved.companies(),
    readAt: await saved.readAt(),
  });
}
