import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Page } from "@/components/ui";
import { store } from "@/data/store";
import { startOfDay, today } from "@/data/today";
import { mayCall, zoneOf } from "@/features/go/hours";
import { openingOf } from "@/features/go/opening";
import { todosOf } from "@/features/go/queue";
import { type Card, Station } from "@/features/go/station";
import { personAt } from "@/features/linkedin/pick";
import { readLog } from "@/features/news/log";
import { centreOf } from "@/features/notices/notices";
import { isTry } from "@/features/outreach/plan";
import { COUNTRIES, COUNTRY_KEYS, isCountry } from "@/lib/countries";

export const metadata: Metadata = { title: "Reach out" };

/** Enough for an outing. More follow as these are done. */
const SHOWN = 25;
const HISTORY = 5;

/** Whom to contact next, one at a time. */
export default async function GoPage({ searchParams }: PageProps<"/go">) {
  await connection();
  const wanted = String((await searchParams).country ?? "");
  const country = isCountry(wanted) ? wanted : "CA";
  const saved = await store();
  const day = today();
  const pipelines = await saved.pipelines();
  const messages = await saved.linkedIn();
  const summaries = await saved.summaries();
  const fits = await saved.fits();
  const { events } = await readLog(saved);
  const list = (await saved.lists()).find(
    ({ name, isDaily, count }) => isDaily && name === day && count,
  );
  const now = new Date();
  const todos = todosOf({
    waiting: centreOf(events, pipelines, "", new Date().toISOString()).waiting,
    messages,
    pipelines,
    daily: list ? ((await saved.list(list.id))?.companies ?? []) : [],
    ready: (await saved.savedCompanies()).filter(
      ({ id }) => pipelines[id]?.stage === "ready",
    ),
    companies: await saved.companies(country),
    fits,
    refused: (id) => !!summaries[id]?.refusesEmail,
    hasName: (id) => !!summaries[id]?.hasDecisionMaker,
    isOpen: (company) => mayCall(zoneOf(company), now),
    today: day,
  });
  const cards: Card[] = [];
  for (const todo of todos.slice(0, SHOWN)) {
    const record = await saved.record(todo.companyId);
    if (!record) continue;
    const { company, contacts, linkedin, outreach, sender } = record;
    const person = personAt(contacts);
    const isLinkedIn = ["invite", "message", "accepted"].includes(todo.task);
    cards.push({
      ...todo,
      company: company.name,
      place: [company.city, company.province].filter(Boolean).join(", "),
      fit: fits[company.id],
      person: (isLinkedIn ? linkedin?.person : person?.name) ?? null,
      title: (isLinkedIn ? linkedin?.title : person?.title) ?? null,
      phone: person?.phone ?? company.phone,
      linkedin,
      history: outreach.slice(0, HISTORY),
      zone: zoneOf(company),
      opening: openingOf(company, person?.name ?? null, sender, outreach[0]),
    });
  }
  const start = startOfDay();
  const done = events.filter(({ at, kind }) => at >= start && isTry(kind));
  return (
    <Page
      section="reach"
      title="Reach out"
      intro={
        <span className="tabular-nums">
          {todos.length} waiting, {done.length} done today
        </span>
      }
    >
      <div className="mx-auto grid max-w-xl gap-4">
        <Station
          cards={cards}
          country={country}
          today={day}
          drafts={
            Object.values(messages).filter(({ status }) => status === "draft")
              .length
          }
        />
        <nav aria-label="New people from" className="flex flex-wrap gap-x-4">
          <span className="py-2 text-muted">New people from</span>
          {COUNTRY_KEYS.map((key) => (
            <Link
              key={key}
              href={`/go?country=${key}`}
              aria-current={key === country ? "page" : undefined}
              className={`py-2 ${key === country ? "font-semibold" : "text-muted underline underline-offset-4"}`}
            >
              {COUNTRIES[key].label}
            </Link>
          ))}
        </nav>
      </div>
    </Page>
  );
}
