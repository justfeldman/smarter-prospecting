import { connection } from "next/server";
import { MapExplorer } from "@/features/map/map-explorer";
import { store } from "@/data/store";
import { today } from "@/data/today";

export default async function MapPage() {
  await connection();
  return (
    <MapExplorer
      lists={store().lists()}
      memberships={store().memberships()}
      fits={store().fits()}
      pipelines={store().pipelines()}
      todayName={today()}
    />
  );
}
