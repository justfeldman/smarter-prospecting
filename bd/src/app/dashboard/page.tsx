import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { NextStep, Page, Panel, quietButton } from "@/components/ui";
import { store } from "@/data/store";
import { today } from "@/data/today";
import { summarise, type Tally } from "@/features/dashboard/summarise";
import { STAGES } from "@/features/pipeline/stages";
import { COUNTRIES, COUNTRY_KEYS, isCountry } from "@/lib/countries";
import { SEGMENTS } from "@/lib/segments";

export const metadata: Metadata = { title: "Our list" };

const number = (value: number) => value.toLocaleString("en-CA");
const share = (part: number, whole: number) =>
  whole ? `${Math.round((100 * part) / whole)}%` : "–";

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ country?: string }>;
}) {
  await connection();
  const asked = (await searchParams).country;
  const country = isCountry(asked) ? asked : "CA";
  const saved = await store();
  const { total, segments, stages, followUps } = summarise(
    await saved.companies(country),
    await saved.fits(),
    await saved.summaries(),
    await saved.pipelines(),
  );
  const best = segments
    .filter(([, tally]) => tally.checked >= 20)
    .toSorted(([, a], [, b]) => b.high / b.checked - a.high / a.checked)[0];
  const count = (stage: string) =>
    stages.find(([key]) => key === stage)?.[1] ?? 0;
  const figures = [
    ["Businesses found", total.found],
    ["Checked for fit", total.checked],
    ["High priority", total.high],
    ["With an ad tag", total.adTag],
    ["Decision-maker named", total.decisionMaker],
    ["Ready to contact", count("ready")],
  ] as const;
  const now = today();
  return (
    <Page
      section="performance"
      title="Our list"
      intro={
        best
          ? `${SEGMENTS[best[0]].label} fit best so far: ${share(best[1].high, best[1].checked)} of those checked are high priority.`
          : "Check the fit of some companies on the map to see where to spend your time."
      }
      action={
        <Link href="/map" className={quietButton}>
          Open the map
        </Link>
      }
    >
      <nav aria-label="Country" className="mb-4 flex gap-2">
        {COUNTRY_KEYS.map((key) => (
          <Link
            key={key}
            href={`/dashboard?country=${key}`}
            aria-current={key === country ? "page" : undefined}
            className={`${quietButton} ${key === country ? "border-accent! text-accent-strong" : ""}`}
          >
            {COUNTRIES[key].label}
          </Link>
        ))}
      </nav>
      <dl className="mb-6 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-3">
        {figures.map(([label, value]) => (
          <div key={label} className="flex flex-col bg-surface px-4 py-3">
            <dt className="text-muted">{label}</dt>
            <dd className="text-2xl font-semibold tabular-nums">
              {number(value)}
            </dd>
          </div>
        ))}
      </dl>

      <h2 className="mb-2 font-semibold">Fit by type of business</h2>
      <Panel>
        <ul className="divide-y divide-line">
          {segments.map(([key, tally]) => (
            <li key={key} className="grid gap-2 px-4 py-3">
              <p className="flex flex-wrap justify-between gap-x-4">
                <strong className="font-semibold">{SEGMENTS[key].label}</strong>
                <span className="tabular-nums text-muted">
                  {number(tally.checked)} checked of {number(tally.found)}
                </span>
              </p>
              {tally.checked > 0 && (
                <>
                  <Bar tally={tally} />
                  <p className="tabular-nums text-muted">
                    {number(tally.high)} high, {number(tally.medium)} medium,{" "}
                    {number(tally.low)} low. Ad tag on{" "}
                    {share(tally.adTag, tally.checked)}.
                    {tally.unreadable > 0 &&
                      ` ${number(tally.unreadable)} more could not be read.`}
                  </p>
                </>
              )}
            </li>
          ))}
        </ul>
      </Panel>

      <div className="mt-6 grid items-start gap-6 lg:grid-cols-2">
        <section>
          <h2 className="mb-2 font-semibold">Pipeline</h2>
          <Panel>
            <ul className="divide-y divide-line">
              {stages.map(([key, value]) => (
                <li key={key} className="flex justify-between px-4 py-2.5">
                  <span>{STAGES[key].label}</span>
                  <span className="font-semibold tabular-nums">{value}</span>
                </li>
              ))}
            </ul>
          </Panel>
        </section>
        <section>
          <h2 className="mb-2 font-semibold">Follow-ups</h2>
          {followUps.length ? (
            <Panel>
              <ul className="divide-y divide-line">
                {followUps.slice(0, 20).map(({ company, date, stage }) => (
                  <li
                    key={company.id}
                    className="flex justify-between gap-3 px-4 py-2.5"
                  >
                    <span className="min-w-0">
                      <Link
                        className="font-medium hover:underline"
                        href={`/companies/${company.id}`}
                      >
                        {company.name}
                      </Link>
                      <span className="block text-muted">
                        {STAGES[stage].label}
                      </span>
                    </span>
                    <span
                      className={`shrink-0 tabular-nums ${date <= now ? "font-medium text-notice" : "text-muted"}`}
                    >
                      {date === now
                        ? "Today"
                        : date < now
                          ? `Overdue, ${date}`
                          : date}
                    </span>
                  </li>
                ))}
              </ul>
            </Panel>
          ) : (
            <NextStep href="/go" action="Reach out">
              None set. Reach somebody, then choose the day to go back to them.
            </NextStep>
          )}
        </section>
      </div>
    </Page>
  );
}

function Bar({ tally }: { tally: Tally }) {
  const width = (value: number) => ({
    width: `${(100 * value) / (tally.high + tally.medium + tally.low)}%`,
  });
  return (
    <div
      aria-hidden
      className="flex h-3 gap-px overflow-hidden rounded bg-subtle"
    >
      <span className="bg-accent" style={width(tally.high)} />
      <span className="bg-accent/45" style={width(tally.medium)} />
      <span className="bg-line" style={width(tally.low)} />
    </div>
  );
}
