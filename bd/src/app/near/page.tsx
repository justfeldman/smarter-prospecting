import type { Metadata } from "next";
import { connection } from "next/server";
import { Page } from "@/components/ui";
import { store } from "@/data/store";
import { startOfDay, today } from "@/data/today";
import { openingOf } from "@/features/go/opening";
import { cardOf } from "@/features/near/card";
import { type Item, Near } from "@/features/near/near";
import { ROAD } from "@/features/near/places";
import { readLog } from "@/features/news/log";

export const metadata: Metadata = { title: "Near me" };

/** For somebody on the road: what is close by, whom to ask for, and what came of it. */
export default async function NearPage() {
  await connection();
  const saved = await store();
  const fits = await saved.fits();
  const list = (await saved.lists()).find(
    ({ name, isDaily }) => name === ROAD && !isDaily,
  );
  const items: Item[] = [];
  for (const { id } of (list && (await saved.list(list.id)))?.companies ?? []) {
    const record = await saved.record(id);
    if (!record) continue;
    const { company, contacts, pipeline, sender, outreach, notes } = record;
    const card = cardOf(company, contacts, fits[id], pipeline ?? undefined);
    items.push({
      ...card,
      opening: openingOf(company, card.person, sender, outreach[0]),
      lastWords: outreach.find(({ text }) => text)?.text ?? null,
      notes,
      followUp: pipeline?.followUp ?? null,
    });
  }
  const start = startOfDay();
  const { events } = await readLog(saved);
  const done = new Set(
    events
      .filter(({ at, kind }) => at >= start && ["visit", "call"].includes(kind))
      .map(({ companyId }) => companyId),
  ).size;
  return (
    <Page section="find" title="Near me">
      <Near items={items} today={today()} done={done} />
    </Page>
  );
}
