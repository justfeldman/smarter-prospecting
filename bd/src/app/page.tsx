import { connection } from "next/server";
import { MapExplorer } from "@/components/map-explorer";
import { DAILY_TARGET, store } from "@/lib/store";
import { today } from "@/lib/today";

export default async function MapPage() {
  await connection();
  return (
    <MapExplorer
      lists={store().lists()}
      memberships={store().memberships()}
      todayName={today()}
      target={DAILY_TARGET}
    />
  );
}
