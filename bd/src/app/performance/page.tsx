import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { NextStep, Page, Panel } from "@/components/ui";
import { store } from "@/data/store";
import { today } from "@/data/today";
import {
  contactTrends,
  outcomes,
  type Verdict,
} from "@/features/learning/learn";
import {
  COUNTS,
  makeEdition,
  type Period,
  PERIODS,
} from "@/features/news/edition";
import { readLog } from "@/features/news/log";
import { byCompany } from "@/features/outreach/campaign";

export const metadata: Metadata = { title: "Performance" };

const number = (value: number) => value.toLocaleString("en-CA");
const FIRST = ["contacted", "talks", "replies", "meetings", "clients"] as const;
const HOW = ["emails", "calls", "visits", "messages"] as const;
const QUESTIONS: Record<string, string> = {
  "Type of business": "Which businesses",
  "First contact": "Which first contact",
  "Who we wrote to": "Does a name help",
  Region: "Where",
};
const SAYS: Record<Verdict, string> = {
  better: "Better than the rest",
  worse: "Worse than the rest",
  same: "No clear difference",
  early: "Too early to tell",
};
const ROWS = 5;

/** What came of our outreach, and where it works. */
export default async function PerformancePage({
  searchParams,
}: PageProps<"/performance">) {
  await connection();
  const wanted = String((await searchParams).period ?? "week");
  const period = (Object.hasOwn(PERIODS, wanted) ? wanted : "week") as Period;
  const saved = await store();
  const { events, articles } = await readLog(saved);
  const pipelines = await saved.pipelines();
  const { counts, before } = makeEdition(
    events,
    pipelines,
    articles,
    period,
    today(),
  );
  const contacts = byCompany(await saved.contacts());
  const trends = contactTrends(
    outcomes(
      await saved.savedCompanies(),
      await saved.allTouches(),
      pipelines,
      new Date().toISOString(),
    ),
    contacts,
    await saved.fits(),
  );
  const questions = Object.entries(QUESTIONS).map(
    ([trait, title]) =>
      [title, trends.filter((trend) => trend.trait === trait)] as const,
  );
  return (
    <Page
      section="performance"
      title="Performance"
      action={
        <nav aria-label="Period" className="flex gap-4">
          {Object.entries(PERIODS).map(([key, { label }]) => (
            <Link
              key={key}
              href={`/performance?period=${key}`}
              aria-current={key === period ? "page" : undefined}
              className={`flex min-h-10 items-center ${key === period ? "font-semibold" : "text-muted underline underline-offset-4"}`}
            >
              {label}
            </Link>
          ))}
        </nav>
      }
    >
      <div className="grid gap-7">
        <section aria-label="Results">
          <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-5">
            {FIRST.map((key) => (
              <div
                key={key}
                className="flex flex-col bg-surface px-4 py-3 max-sm:first:col-span-2"
              >
                <dt className="text-muted">{COUNTS[key]}</dt>
                <dd>
                  <strong className="text-2xl font-semibold tabular-nums">
                    {number(counts[key])}
                  </strong>
                  <span className="block text-xs tabular-nums text-muted">
                    {PERIODS[period].before}: {number(before[key])}
                  </span>
                </dd>
              </div>
            ))}
          </dl>
          <p className="mt-2 tabular-nums text-muted">
            Done:{" "}
            {HOW.map(
              (key) => `${COUNTS[key].toLowerCase()} ${number(counts[key])}`,
            ).join(", ")}
            . A conversation is by phone or in person. A reply is written.
          </p>
        </section>
        <section>
          <h2 className="text-lg font-semibold">What works</h2>
          <p className="mb-3 max-w-prose text-muted">
            How many showed interest, of everybody who had a week to answer.
            Find uses this to choose the next businesses. Below 30 contacts it
            says nothing, because a difference could be luck.
          </p>
          {trends.length ? (
            <div className="grid items-start gap-5 md:grid-cols-2">
              {questions.map(
                ([title, rows]) =>
                  rows.length > 0 && (
                    <section key={title}>
                      <h3 className="mb-2 font-semibold">{title}</h3>
                      <Panel>
                        <ul className="divide-y divide-line">
                          {rows
                            .slice(0, ROWS)
                            .map(({ value, good, all, verdict }) => (
                              <li
                                key={value}
                                className="flex justify-between gap-4 px-4 py-2.5"
                              >
                                <span className="min-w-0 break-words">
                                  {value}
                                  <span className="block text-muted">
                                    {SAYS[verdict]}
                                  </span>
                                </span>
                                <span className="shrink-0 tabular-nums">
                                  {number(good)} of {number(all)}
                                </span>
                              </li>
                            ))}
                        </ul>
                      </Panel>
                    </section>
                  ),
              )}
            </div>
          ) : (
            <NextStep href="/go" action="Reach out">
              Nobody has had a week to answer yet.
            </NextStep>
          )}
        </section>
      </div>
    </Page>
  );
}
