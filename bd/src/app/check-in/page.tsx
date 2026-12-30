import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Page, Panel, textLink } from "@/components/ui";
import { store } from "@/data/store";
import { today } from "@/data/today";
import { CheckIn } from "@/features/checkin/check-in";
import { countThemes } from "@/features/checkin/themes";
import { contactTrends, ENOUGH, outcomes } from "@/features/learning/learn";
import { readLog } from "@/features/news/log";
import { byCompany, CAMPAIGN } from "@/features/outreach/campaign";
import { DueList } from "@/features/outreach/due-list";
import { OUTREACH } from "@/features/outreach/plan";

export const metadata: Metadata = { title: "Say what happened" };

const DUE = 5;
const LATEST = 8;
const DONE: Record<string, string> = {
  ...Object.fromEntries(
    Object.entries(OUTREACH).map(([kind, { done }]) => [kind, done]),
  ),
  client: "Became a client",
  no: "Not a fit",
};

/** The one page for somebody with no time: say what happened, see what is next and what it taught us. */
export default async function CheckInPage() {
  await connection();
  const saved = await store();
  const companies = await saved.savedCompanies();
  const pipelines = await saved.pipelines();
  const { events } = await readLog(saved);
  const results = outcomes(
    companies,
    await saved.allTouches(),
    pipelines,
    new Date().toISOString(),
  );
  const settled = results.filter(({ answer }) => answer !== "waiting").length;
  const patterns = contactTrends(
    results,
    byCompany(await saved.contacts()),
    await saved.fits(),
  ).filter(({ verdict }) => verdict === "better" || verdict === "worse");
  const themes = countThemes(
    events,
    new Map(companies.map(({ id, segment }) => [id, segment])),
  );
  const hasCampaign = (await saved.lists()).some(
    ({ name, count }) => name === CAMPAIGN && count,
  );
  const latest = events.toReversed().slice(0, LATEST);
  return (
    <Page
      section="reach"
      title="Say what happened"
      intro="Say what happened with any business. We file it, plan the next step and learn from it."
    >
      <CheckIn today={today()} />
      <div className="mt-8 grid gap-8 lg:grid-cols-2">
        <section>
          <h2 className="mb-2 font-semibold">Do next</h2>
          <DueList
            companies={companies}
            pipelines={pipelines}
            today={today()}
            limit={DUE}
          />
          {hasCampaign && (
            <p className="mt-3">
              <Link href="/email/campaign" className={textLink}>
                Read and approve today’s emails
              </Link>
            </p>
          )}
        </section>
        <section>
          <h2 className="mb-2 font-semibold">What it has learned</h2>
          <Panel>
            <ul className="divide-y divide-line">
              {patterns.map(({ trait, value, good, all, verdict }) => (
                <li key={trait + value} className="px-4 py-2.5">
                  <span className="font-medium">
                    {trait}: {value}
                  </span>
                  <span className="block tabular-nums text-muted">
                    {verdict === "better" ? "▲ Better" : "▼ Worse"} than the
                    rest, {good} of {all} interested
                  </span>
                </li>
              ))}
              {themes.map(({ name, companies: count, mostly }) => (
                <li key={name} className="px-4 py-2.5">
                  <span className="font-medium">{name}</span>
                  <span className="block tabular-nums text-muted">
                    Came up at {count} {count === 1 ? "business" : "businesses"}
                    {mostly && `, mostly ${mostly.toLowerCase()}`}
                  </span>
                </li>
              ))}
              {!patterns.length && (
                <li className="px-4 py-2.5 text-muted">
                  {settled} {settled === 1 ? "business has" : "businesses have"}{" "}
                  a clear outcome so far. To say what works, it needs {ENOUGH}{" "}
                  of one kind and {ENOUGH} others.
                </li>
              )}
            </ul>
          </Panel>
          <p className="mt-3">
            <Link href="/ai" className={textLink}>
              See where it looks next
            </Link>
          </p>
        </section>
      </div>
      {latest.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-2 font-semibold">Latest progress</h2>
          <Panel>
            <ul className="divide-y divide-line">
              {latest.map(({ at, companyId, company, kind, text }, index) => (
                <li key={index} className="px-4 py-2.5">
                  <Link
                    href={`/companies/${companyId}`}
                    className="font-medium hover:underline"
                  >
                    {company}
                  </Link>
                  <span className="text-muted">
                    {" "}
                    {DONE[kind] ?? kind},{" "}
                    <time dateTime={at} className="tabular-nums">
                      {at.slice(0, 10)}
                    </time>
                  </span>
                  {text && <span className="block break-words">{text}</span>}
                </li>
              ))}
            </ul>
          </Panel>
        </section>
      )}
    </Page>
  );
}
