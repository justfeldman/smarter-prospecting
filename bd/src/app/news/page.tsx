import type { Metadata } from "next";
import { Source_Serif_4 } from "next/font/google";
import Link from "next/link";
import { connection } from "next/server";
import type { ReactNode } from "react";
import { Tabs } from "@/components/ui";
import { store } from "@/data/store";
import { today } from "@/data/today";
import {
  COUNTS,
  dayName,
  makeEdition,
  type Period,
  PERIODS,
  type Story,
} from "@/features/news/edition";
import { readLog } from "@/features/news/log";
import { GetNews } from "@/features/news/news-forms";
import { PrintButton } from "@/features/news/print-button";
import { newsStep } from "@/features/news/refresh";
import { sampleLog } from "@/features/news/sample";
import { TOPICS } from "@/features/news/topics";
import { READS_WEB } from "@/lib/environment";

export const metadata: Metadata = { title: "News" };

const serif = Source_Serif_4({ subsets: ["latin"], weight: ["400", "700"] });
const NAMES = 10;
const NEXT = 6;
const number = (value: number) => value.toLocaleString("en-CA");

export default async function NewsPage({ searchParams }: PageProps<"/news">) {
  await connection();
  const query = await searchParams;
  const wanted = String(query.period ?? "week");
  const period = (Object.hasOwn(PERIODS, wanted) ? wanted : "week") as Period;
  const isSample = query.sample === "1";
  const saved = await store();
  const now = today();
  const log = isSample
    ? sampleLog(now)
    : { ...(await readLog(saved)), pipelines: await saved.pipelines() };
  const paper = makeEdition(
    log.events,
    log.pipelines,
    log.articles,
    period,
    now,
  );
  const business = isSample
    ? "Sample Studio"
    : (await saved.sender())?.business;
  const step = newsStep();
  const { lead, stories, waiting, next, news } = paper;

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6 lg:px-8 print:max-w-none print:p-0">
      <Tabs of="performance" />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 print:hidden">
        <nav aria-label="Period" className="flex gap-4">
          {Object.entries(PERIODS).map(([key, { label }]) => (
            <Link
              key={key}
              href={`/news?period=${key}${isSample ? "&sample=1" : ""}`}
              aria-current={key === period ? "page" : undefined}
              className={`flex min-h-10 items-center ${key === period ? "font-semibold" : "text-muted underline underline-offset-4"}`}
            >
              {label}
            </Link>
          ))}
        </nav>
        <div className="flex flex-wrap items-center gap-3">
          {READS_WEB && (
            <>
              <GetNews step={step} busy={!!step} />
              <PrintButton />
            </>
          )}
        </div>
      </div>

      {(isSample || !log.events.length) && (
        <p className="mb-4 rounded-md bg-notice-soft px-4 py-3 text-notice print:hidden">
          {isSample
            ? "This is a sample. Every company and number in it is made up. "
            : "You have not logged any outreach yet. "}
          <Link
            href={isSample ? "/news" : "/news?sample=1"}
            className="font-medium underline underline-offset-4"
          >
            {isSample ? "Go to your own newspaper" : "See a sample newspaper"}
          </Link>
        </p>
      )}

      <article
        className={`${serif.className} border border-line bg-surface p-4 text-[15px] leading-snug sm:p-8 print:border-0 print:p-0 print:text-[8.5pt]`}
      >
        <header className="border-b-4 border-double border-ink pb-2 text-center">
          <h1 className="break-words text-4xl font-bold leading-none sm:text-6xl print:text-4xl">
            {business ? `${business} News` : "Outreach News"}
          </h1>
          <p className="mt-3 flex flex-wrap justify-between gap-x-4 border-t border-ink pt-2 text-sm">
            <span>
              {new Date(`${now}T12:00:00`).toLocaleDateString("en-CA", {
                dateStyle: "full",
              })}
            </span>
            <span>
              Our outreach
              {paper.from === paper.to
                ? " today"
                : `, ${dayName(paper.from)} to ${dayName(paper.to)}`}
            </span>
          </p>
        </header>

        <dl className="grid grid-cols-2 gap-y-3 border-b border-ink py-3 text-center sm:grid-cols-4 lg:grid-cols-4 print:grid-cols-8">
          {(Object.keys(COUNTS) as (keyof typeof COUNTS)[]).map((key) => (
            <div key={key} className="flex flex-col-reverse justify-end px-1">
              <dt className="text-sm print:text-[8pt]">
                {COUNTS[key]}
                <span className="block text-muted">
                  {PERIODS[period].before}: {number(paper.before[key])}
                </span>
              </dt>
              <dd className="text-3xl font-bold tabular-nums">
                {number(paper.counts[key])}
              </dd>
            </div>
          ))}
        </dl>

        <div className="grid gap-6 py-5 lg:grid-cols-3 print:grid-cols-3 print:gap-5 print:py-3">
          <section className="min-w-0 lg:col-span-2 print:col-span-2">
            <h2 className="break-words text-3xl font-bold leading-tight sm:text-4xl print:text-3xl">
              {lead ? (
                <Name isSample={isSample} id={lead.companyId}>
                  {paper.headline}
                </Name>
              ) : (
                paper.headline
              )}
            </h2>
            {lead ? (
              <div className="mt-3 text-lg leading-normal print:text-[11pt]">
                <Text story={lead} />
              </div>
            ) : (
              <p className="mt-3 text-lg leading-normal print:text-[11pt]">
                {stories.length
                  ? "The answers are below."
                  : paper.counts.contacted
                    ? "Nobody we contacted in this period has answered so far. The follow-ups are on the right."
                    : "Emails, calls, replies and meetings fill this page as soon as they are sent or logged."}
                {!paper.counts.contacted && (
                  <Link
                    href="/outbound"
                    className="ml-1 underline underline-offset-4 print:hidden"
                  >
                    Start with today’s list
                  </Link>
                )}
              </p>
            )}
            <section className="mt-5 border-t border-line pt-4 print:mt-3 print:pt-3">
              <h2 className="text-xl font-bold print:text-[12pt]">
                In the press: the businesses we contacted
              </h2>
              {news.length ? (
                <ul className="mt-2 grid gap-x-6 gap-y-3 sm:grid-cols-2 print:grid-cols-2">
                  {news.map((item) => (
                    <li key={item.id} className="min-w-0 break-words">
                      {isSample ? (
                        <strong className="block">{item.title}</strong>
                      ) : (
                        <a
                          className="font-bold underline underline-offset-4 print:line-clamp-2"
                          href={item.url}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {item.title}
                        </a>
                      )}
                      <span className="block text-muted">
                        {item.company}. {TOPICS[item.topic]}. {item.publisher},{" "}
                        {item.publishedOn
                          ? dayName(item.publishedOn)
                          : `seen ${dayName(item.seenOn)}`}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1">
                  The news we read in this period names none of them.
                </p>
              )}
            </section>
          </section>
          <aside className="grid min-w-0 content-start gap-5 lg:border-l lg:border-line lg:pl-6 print:border-l print:border-line print:pl-4">
            <Column title="What comes next">
              {next.length ? (
                <ul>
                  {next.slice(0, NEXT).map(({ companyId, company, day }) => (
                    <li
                      key={companyId}
                      className="flex justify-between gap-3 py-0.5"
                    >
                      <span className="min-w-0 break-words">
                        <Name isSample={isSample} id={companyId}>
                          {company}
                        </Name>
                      </span>
                      <span className="shrink-0">
                        {day < now
                          ? "Overdue"
                          : day === now
                            ? "Today"
                            : dayName(day)}
                      </span>
                    </li>
                  ))}
                  <Rest count={next.length - NEXT} />
                </ul>
              ) : (
                <p>No follow-ups in the next 7 days.</p>
              )}
            </Column>
            <Column title={`Waiting for an answer: ${number(waiting.length)}`}>
              <p className="break-words">
                {waiting.length
                  ? waiting
                      .slice(0, NAMES)
                      .map(({ company }) => company)
                      .join(", ") +
                    (waiting.length > NAMES
                      ? ` and ${number(waiting.length - NAMES)} more.`
                      : ".")
                  : "Nobody from this period."}
              </p>
            </Column>
          </aside>
        </div>

        {stories.length > 0 && (
          <section className="border-t border-ink py-4 print:py-3">
            <h2 className="sr-only">More stories</h2>
            <div className="grid gap-x-6 gap-y-5 sm:grid-cols-2 lg:grid-cols-3 print:grid-cols-3 print:gap-y-2">
              {stories.map((story) => (
                <div key={story.companyId} className="min-w-0">
                  <h3 className="break-words text-xl font-bold leading-tight print:text-[12pt]">
                    <Name isSample={isSample} id={story.companyId}>
                      {story.headline}
                    </Name>
                  </h3>
                  <div className="mt-1">
                    <Text story={story} />
                  </div>
                </div>
              ))}
            </div>
            {paper.more > 0 && (
              <p className="mt-3 text-muted">
                {number(paper.more)} more did not fit on the page. The Pipeline
                page shows everybody.
              </p>
            )}
          </section>
        )}

        <footer className="mt-4 border-t border-line pt-2 text-sm text-muted print:mt-0 print:text-[7.5pt]">
          Counted and quoted from the outreach log and the articles that we
          read. Nothing here is written by an AI.
        </footer>
      </article>
    </div>
  );
}

/** A made-up company has no page to open. */
const Name = ({
  id,
  isSample,
  children,
}: {
  id: string;
  isSample: boolean;
  children: string;
}) =>
  isSample ? (
    children
  ) : (
    <Link
      className="underline-offset-4 hover:underline"
      href={`/companies/${id}`}
    >
      {children}
    </Link>
  );

const Text = ({ story }: { story: Story }) => (
  <p className="break-words print:line-clamp-8">
    {story.city && <strong>{story.city}. </strong>}
    {story.sentences.join(" ")}
  </p>
);

function Column({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="mb-1 border-b border-line pb-1 font-bold">{title}</h2>
      {children}
    </section>
  );
}

const Rest = ({ count }: { count: number }) =>
  count > 0 && <li className="text-muted">and {number(count)} more</li>;
