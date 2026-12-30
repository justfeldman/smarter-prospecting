import type { Metadata } from "next";
import { connection } from "next/server";
import { store } from "@/data/store";
import { today } from "@/data/today";
import { MapExplorer } from "@/features/map/map-explorer";

export const metadata: Metadata = { title: "Map" };

export default async function MapPage() {
  await connection();
  const saved = await store();
  return (
    <MapExplorer
      lists={await saved.lists()}
      memberships={await saved.memberships()}
      fits={await saved.fits()}
      pipelines={await saved.pipelines()}
      todayName={today()}
    />
  );
}
