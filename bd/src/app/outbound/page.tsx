import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { CompanyTable } from "@/features/companies/company-table";
import { NextStep, Page, quietButton } from "@/components/ui";
import {
  DAILY_TARGET,
  type RecordSummary,
  type Stage,
  TOP_TARGET,
} from "@/data/model";
import { ResearchProgress } from "@/features/research/research-progress";
import { SuggestTopButton } from "@/features/fit/top-buttons";
import { Step } from "@/features/outreach/step";
import { DueList } from "@/features/outreach/due-list";
import { store } from "@/data/store";
import { listTitle, today } from "@/data/today";

export const metadata: Metadata = { title: "Today’s 100" };

const STAGES = [
  ["Source", "Pick 100 companies on the map"],
  ["Research", "Read each company’s website for contacts, news and fit"],
  ["Rank", "Choose the top 10 for a personal pitch"],
  ["Write", "Pick a template on the company’s Outreach tab"],
  ["Review and send", "Read every email before you send it"],
  ["Track", "Replies, meetings and follow-ups"],
];

export default async function OutboundPage() {
  await connection();
  const name = today();
  const saved = await store();
  const daily = (await saved.lists()).find(
    (list) => list.isDaily && list.name === name,
  );
  const companies = (daily && (await saved.list(daily.id))?.companies) ?? [];
  const summaries = await saved.summaries();
  const fits = await saved.fits();
  const top = daily ? await saved.top(daily.id) : [];
  const scored = companies.filter(({ id }) => fits[id]?.score).length;
  const withStatus = (status: RecordSummary["status"]) =>
    companies.filter(({ id }) => (summaries[id]?.status ?? null) === status);
  const read = withStatus("done").length;
  const unread = withStatus("unavailable").length;
  const queued = withStatus("queued").length;
  const named = companies.filter(({ id }) => summaries[id]?.lead).length;
  const pipelines = await saved.pipelines();
  const working = (stage: Stage) =>
    Object.values(pipelines).filter((p) => p.stage === stage).length;
  const progress = [
    `${companies.length} of ${DAILY_TARGET} picked`,
    `${read} of ${companies.length} websites read${unread ? `, ${unread} could not be` : ""}. ${named} with a named contact`,
    `${top.length} of ${TOP_TARGET} chosen. ${scored} scored`,
    "One at a time, from four templates",
    `${working("contacted")} contacted, waiting for an answer`,
    `${working("replied")} replied, ${working("meeting")} with a meeting`,
  ];
  const first = top[0] ?? companies[0]?.id;
  // With nothing picked, the steps in between have nowhere to go but the map.
  const targets = [
    "/map",
    first ? "#today" : "/map",
    first ? "#today" : "/map",
    first ? `/companies/${first}` : "/map",
    "/email",
    "/pipeline",
  ];
  return (
    <Page
      title="Today’s 100"
      intro={listTitle({ name, isDaily: true })}
      action={
        <div className="flex flex-wrap gap-2">
          {daily && companies.length > 0 && (
            <a href={`/lists/${daily.id}/csv`} className={quietButton}>
              Export call list
            </a>
          )}
          <Link href="/map" className={quietButton}>
            Pick on the map
          </Link>
        </div>
      }
    >
      <ol className="mb-6 grid gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-2 lg:grid-cols-3">
        {STAGES.map(([title, text], index) => (
          <li key={title}>
            <Step to={targets[index]}>
              <h2 className="font-semibold">
                {index + 1}. {title}
              </h2>
              <p className="text-muted">{text}</p>
              <p className="mt-1 text-xs tabular-nums">
                <strong className="font-semibold">{progress[index]}</strong>
              </p>
            </Step>
          </li>
        ))}
      </ol>
      <h2 className="mb-2 font-semibold">Follow-ups due</h2>
      <div className="mb-6">
        <DueList
          companies={await saved.savedCompanies()}
          pipelines={pipelines}
          today={name}
        />
      </div>
      <h2 id="today" tabIndex={-1} className="mb-2 font-semibold">
        Today’s {DAILY_TARGET}
      </h2>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        {top.length < TOP_TARGET && scored > top.length && (
          <SuggestTopButton listId={daily!.id} />
        )}
        <ResearchProgress
          untouched={withStatus(null).map(({ id }) => id)}
          queued={queued}
        />
      </div>
      {companies.length ? (
        <CompanyTable
          companies={companies}
          summaries={summaries}
          fits={fits}
          listId={daily!.id}
          top={top}
        />
      ) : (
        <NextStep href="/map" action="Pick on the map">
          Nothing picked yet today. Press “Add the best 100 to today” on the
          map.
        </NextStep>
      )}
    </Page>
  );
}
