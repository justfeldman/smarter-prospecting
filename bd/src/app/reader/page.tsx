import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Page, Panel, textLink } from "@/components/ui";
import { store, workspaceOf } from "@/data/store";
import { startOfDay, today } from "@/data/today";
import { GetNews, NotThem, TestWebsite } from "@/features/news/news-forms";
import { PRIORITIES } from "@/features/fit/score";
import { newsStep } from "@/features/news/refresh";
import { FEEDS, WORLD } from "@/features/news/sources";
import { lastEmails, type NewsItem, suggest } from "@/features/news/suggest";
import { isTopic, TOPICS } from "@/features/news/topics";
import { BatchSender } from "@/features/outreach/batch-sender";
import {
  type BatchItem,
  byCompany,
  EMAILS_PER_DAY,
} from "@/features/outreach/campaign";
import { connectedAddress } from "@/features/outreach/mail-account";
import { readingNow } from "@/features/research/runner";
import {
  latestArticles,
  latestReadings,
  sourceStates,
} from "@platform/news.ts";
import { FULL } from "@platform/research.ts";

export const metadata: Metadata = { title: "Web reader" };

const ARTICLES = 60;
const READINGS = 25;
const number = (value: number) => value.toLocaleString("en-CA");
const moment = (at: string) => `${at.slice(0, 16).replace("T", " ")} UTC`;

export default async function ReaderPage() {
  await connection();
  const saved = await store();
  const { database, session } = workspaceOf(saved);
  const states = new Map(
    (await sourceStates(database, session)).map((s) => [s.name, s]),
  );
  const articles: NewsItem[] = (
    await latestArticles(database, session, ARTICLES)
  ).map(({ topic, ...item }) => ({
    ...item,
    topic: isTopic(topic) ? topic : "other",
  }));
  const readings = await latestReadings(database, session, FULL, READINGS);
  const contacts = byCompany(await saved.contacts());
  const summaries = articles.length ? await saved.summaries() : {};
  const fits = articles.length ? await saved.fits() : {};
  const pipelines = await saved.pipelines();
  const emailed = lastEmails(await saved.allTouches());
  const sender = await saved.sender();
  const now = today();

  const emails = new Map<string, BatchItem>();
  const notes = new Map<string, string>();
  for (const item of articles) {
    const { companyId } = item;
    if (emails.has(companyId)) {
      notes.set(item.id, "Their other news is used in the email below.");
      continue;
    }
    const company = await saved.company(companyId);
    if (!company) continue;
    const result = suggest(
      item,
      company,
      contacts.get(companyId) ?? [],
      summaries[companyId],
      pipelines[companyId],
      emailed.get(companyId) ?? null,
      sender,
      now,
    );
    if ("email" in result) {
      emails.set(companyId, result.email);
      notes.set(item.id, "A good moment to write. The email is below.");
    } else notes.set(item.id, result.reason);
  }

  const step = newsStep();
  const reading = readingNow();
  const sentToday = (await saved.emailedSince(startOfDay())).length;
  const last = states.get(WORLD) ?? states.get(FEEDS[0].name);
  const ready = sender && (await connectedAddress(saved.userId));
  return (
    <Page
      title="Web reader"
      intro="Collects news about your companies, suggests who to write to, and shows what we read on the web."
    >
      <div className="grid gap-8">
        <section>
          <GetNews step={step} busy={!!step || reading.length > 0} />
          <p className="mt-2 text-muted">
            {last ? `Last read ${moment(last.readAt)}. ` : ""}
            It follows every company in your lists and every business whose
            website we have read.
          </p>
          <details className="mt-2">
            <summary className="cursor-pointer font-medium">
              Where the news comes from
            </summary>
            <ul className="mt-1 divide-y divide-line">
              {[WORLD, ...FEEDS.map(({ name }) => name)].map((name) => {
                const state = states.get(name);
                return (
                  <li
                    key={name}
                    className="flex flex-wrap justify-between gap-x-4 py-1.5"
                  >
                    <span>{name}</span>
                    <span
                      className={
                        state?.problem ? "text-negative" : "text-muted"
                      }
                    >
                      {!state
                        ? "Not read yet"
                        : state.problem
                          ? `Not read: ${state.problem}`
                          : `${number(state.articles)} articles`}
                    </span>
                  </li>
                );
              })}
            </ul>
          </details>
        </section>

        <section>
          <h2 className="mb-2 font-semibold">
            News about your companies{" "}
            <span className="font-normal tabular-nums text-muted">
              {articles.length}
            </span>
          </h2>
          {articles.length ? (
            <Panel>
              <ul className="divide-y divide-line">
                {articles.map((item) => (
                  <li key={item.id} className="px-4 py-3">
                    <p>
                      <Link
                        href={`/companies/${item.companyId}`}
                        className="font-semibold underline-offset-4 hover:underline"
                      >
                        {item.company}
                      </Link>
                      <span className="text-muted">
                        . {TOPICS[item.topic]}
                        {fits[item.companyId]?.priority &&
                          `. Fit: ${PRIORITIES[fits[item.companyId].priority!].label}`}
                      </span>
                    </p>
                    <a
                      className={textLink}
                      href={item.url}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {item.title}
                    </a>
                    <p className="text-muted">
                      {item.publisher},{" "}
                      {item.publishedOn
                        ? `published ${item.publishedOn}`
                        : `seen ${item.seenOn}, date not stated`}
                    </p>
                    <p>{notes.get(item.id)}</p>
                    <p className="flex flex-wrap gap-x-3 text-xs text-muted">
                      {item.matchedBy}. <NotThem {...item} />
                    </p>
                  </li>
                ))}
              </ul>
            </Panel>
          ) : (
            <p className="text-muted">
              {last
                ? "None of your companies were in the news we read."
                : "Nothing yet. Press the button above."}
            </p>
          )}
        </section>

        <section>
          <h2 className="mb-2 font-semibold">Emails this news is good for</h2>
          {!emails.size ? (
            <p className="text-muted">
              None now. An email appears here when a company has good news, an
              address we may use, and no recent email from you.
            </p>
          ) : (
            <>
              {!ready && (
                <p className="mb-3 text-notice">
                  You can read them now. To send, first{" "}
                  <Link
                    href="/connections"
                    className="underline underline-offset-4"
                  >
                    connect your email
                  </Link>{" "}
                  and fill in “About you” on the{" "}
                  <Link href="/email" className="underline underline-offset-4">
                    Email page
                  </Link>
                  .
                </p>
              )}
              <BatchSender
                items={[...emails.values()]}
                room={Math.max(0, EMAILS_PER_DAY - sentToday)}
                todayName={now}
              />
            </>
          )}
        </section>

        <section>
          <h2 className="mb-2 font-semibold">Websites read last</h2>
          {reading.length > 0 && (
            <p role="status" className="mb-2">
              Reading now: {reading.join(", ")}
            </p>
          )}
          {readings.length ? (
            <Panel>
              <ul className="divide-y divide-line">
                {readings.map((item, index) => (
                  <li
                    key={index}
                    className="grid gap-x-4 px-4 py-2 sm:grid-cols-[1fr_1fr_11rem]"
                  >
                    <Link
                      href={`/companies/${item.companyId}`}
                      className="min-w-0 break-words font-medium underline-offset-4 hover:underline"
                    >
                      {item.company}
                    </Link>
                    <span
                      className={`min-w-0 break-words ${item.problem ? "text-notice" : ""}`}
                    >
                      {item.problem
                        ? `Not read: ${item.problem}`
                        : item.isFull
                          ? `Whole site. Pages: ${item.pages}, emails: ${item.emails}, people on file: ${item.people}`
                          : "Home page, for its fit score"}
                    </span>
                    <time
                      dateTime={item.at}
                      className="tabular-nums text-muted"
                    >
                      {moment(item.at)}
                    </time>
                  </li>
                ))}
              </ul>
            </Panel>
          ) : (
            <p className="text-muted">No website has been read yet.</p>
          )}
        </section>

        <section>
          <h2 className="font-semibold">Check how we read a website</h2>
          <p className="mb-3 max-w-prose text-muted">
            Reads one website now and shows every request, every address and why
            it was kept or left out. Nothing is saved.
          </p>
          <TestWebsite />
        </section>
      </div>
    </Page>
  );
}
