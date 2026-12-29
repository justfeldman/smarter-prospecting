import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Page, Panel, quietButton } from "@/components/ui";
import { store } from "@/data/store";
import { EngineSwitch, OpenRegion } from "@/features/learning/engine-switch";
import { currentStep, SITES } from "@/features/learning/engine";
import { knowledge } from "@/features/learning/knowledge";
import {
  type Answer,
  areaName,
  byTry,
  contactTrends,
  decide,
  ENOUGH,
  PATIENCE,
  siteTrends,
  type Trend,
  type Verdict,
} from "@/features/learning/learn";
import { byCompany } from "@/features/outreach/campaign";
import {
  COUNTRIES,
  COUNTRY_KEYS,
  openOrder,
  regionName,
} from "@/lib/countries";

export const metadata: Metadata = { title: "AI" };

const number = (value: number) => value.toLocaleString("en-CA");
const percent = (good: number, all: number) =>
  all
    ? `${((100 * good) / all).toFixed(good && good / all < 0.1 ? 1 : 0)}%`
    : "–";

const VERDICTS: Record<Verdict, string> = {
  better: "▲ Better than the rest",
  worse: "▼ Worse than the rest",
  same: "No clear difference",
  early: "Too early to say",
};

/** What the engine has learned from outreach and from websites, and where that sends it next. */
export default async function AiPage() {
  await connection();
  const saved = await store();
  const { companies, fits, results, areas, rounds } = await knowledge(saved);
  const next = decide(areas, rounds);
  const count = (...answers: Answer[]) =>
    results.filter(({ answer }) => answers.includes(answer)).length;
  const settled = count("interested", "no", "none");
  const figures = [
    ["Contacted", number(results.length)],
    ["Interested", number(count("interested"))],
    ["Said no", number(count("no"))],
    ["No answer", number(count("none"))],
    ["Too recent to count", number(count("waiting"))],
  ] as const;
  const regions = (await saved.regions()).toSorted(
    (a, b) => b.businesses - a.businesses,
  );
  const isOpen = new Set(regions.map((r) => `${r.country}-${r.region}`));
  const closed = COUNTRY_KEYS.flatMap((country) =>
    openOrder(country)
      .filter((region) => !isOpen.has(`${country}-${region}`))
      .map((region) => ({
        country,
        region,
        name: `${regionName(country, region)}, ${COUNTRIES[country].label}`,
      })),
  );
  const sites = siteTrends(companies, fits);
  return (
    <Page
      title="AI"
      intro="It learns from who answers, picks the next area, finds new names there and passes them to the campaign. You approve every email."
    >
      <div className="grid gap-8">
        <Section title="The engine">
          <Panel>
            <div className="grid gap-4 p-4">
              {next ? (
                <div>
                  <p className="text-muted">Next round</p>
                  <p className="text-lg font-semibold">{areaName(next.area)}</p>
                  <p className="max-w-prose">{next.reason}</p>
                </div>
              ) : (
                <p>
                  Nothing is left to read. Open the map once to load a country.
                </p>
              )}
              <EngineSwitch
                growth={await saved.growth()}
                step={currentStep()}
                sites={SITES}
              />
            </div>
          </Panel>
        </Section>

        <Section
          title="What works in our outreach"
          note={`A company counts ${PATIENCE} days after the first contact, or when it answers. A difference is only named with ${ENOUGH} companies on each side and little chance of luck.`}
        >
          <Panel>
            <dl className="grid grid-cols-2 gap-4 p-4 sm:grid-cols-5">
              {figures.map(([label, value]) => (
                <div key={label}>
                  <dt className="text-muted">{label}</dt>
                  <dd className="text-xl font-semibold tabular-nums">
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
          </Panel>
          {settled ? (
            <>
              <Trends
                trends={contactTrends(
                  results,
                  byCompany(await saved.contacts()),
                  fits,
                )}
                what="interested"
              />
              <h3 className="mb-1 mt-4 font-medium">
                Which try got the answer
              </h3>
              <Panel>
                <ul className="divide-y divide-line">
                  {byTry(results).map(({ good, all }, index) => (
                    <li
                      key={index}
                      className="flex justify-between px-4 py-2 tabular-nums"
                    >
                      <span>Email or call {index + 1}</span>
                      <span>
                        {good} of {all} interested
                      </span>
                    </li>
                  ))}
                </ul>
              </Panel>
            </>
          ) : (
            <p className="mt-3 max-w-prose">
              No outcomes yet, so there are no trends to show. Send the first
              batch from the{" "}
              <Link
                href="/email/campaign"
                className="underline underline-offset-4"
              >
                campaign
              </Link>
              . Until then the engine goes by what it reads on websites, below.
            </p>
          )}
        </Section>

        <Section
          title="Where the strong fits are"
          note="From reading websites. A strong fit is a company with a high fit score: it is our estimate, not an answer from them."
        >
          {sites.length ? (
            <Trends trends={sites} what="strong fits" />
          ) : (
            <p className="text-muted">No websites were read yet.</p>
          )}
        </Section>

        <Section
          title="Where it could look next"
          note="Ordered by strong fits and answers, with Australia first, then the United States, then Canada."
        >
          <Panel>
            <ul className="divide-y divide-line">
              {areas.slice(0, 10).map((area) => (
                <li
                  key={areaName(area)}
                  className="grid gap-x-4 px-4 py-2 sm:grid-cols-[2fr_1fr_1fr]"
                >
                  <span className="font-medium">{areaName(area)}</span>
                  <span className="tabular-nums">
                    {area.read
                      ? `${number(area.strong)} strong of ${number(area.read)} read`
                      : "None read yet"}
                  </span>
                  <span className="tabular-nums text-muted">
                    {area.unread === null
                      ? "Not opened yet"
                      : `${number(area.unread)} left to read`}
                  </span>
                </li>
              ))}
            </ul>
          </Panel>
        </Section>

        <Section title="Rounds so far">
          {rounds.length ? (
            <Panel>
              <ul className="divide-y divide-line">
                {rounds.slice(0, 30).map((round) => (
                  <li key={round.at} className="px-4 py-3">
                    <p className="flex flex-wrap justify-between gap-x-4">
                      <strong className="font-semibold">
                        {areaName(round)}
                      </strong>
                      <span className="tabular-nums text-muted">
                        {round.at.slice(0, 16).replace("T", " ")} UTC
                      </span>
                    </p>
                    <p className="tabular-nums">
                      {number(round.sites)} websites read,{" "}
                      {number(round.strong)} strong fits, {number(round.people)}{" "}
                      with a decision-maker named, {number(round.picked)} passed
                      to the campaign.
                    </p>
                    <p className="text-muted">{round.reason}</p>
                    {round.problem && (
                      <p className="text-negative">{round.problem}</p>
                    )}
                  </li>
                ))}
              </ul>
            </Panel>
          ) : (
            <p className="text-muted">None yet.</p>
          )}
        </Section>

        <Section
          title="Databases by region"
          note="Each opened region, from Overture Maps. A download has every business with its phone, website, fit and any named person."
        >
          <OpenRegion choices={closed} busy={!!currentStep()} />
          <Panel>
            <ul className="divide-y divide-line">
              {regions.map(({ country, region, businesses, readAt }) => (
                <li
                  key={country + region}
                  className="flex flex-wrap items-center justify-between gap-x-4 px-4 py-2"
                >
                  <span>
                    <span className="font-medium">
                      {regionName(country, region)}
                    </span>
                    , {COUNTRIES[country].label}
                    <span className="block tabular-nums text-muted">
                      {number(businesses)} businesses, read{" "}
                      {readAt.slice(0, 10)}
                    </span>
                  </span>
                  <a
                    href={`/regions/${country}-${region}/csv`}
                    className={quietButton}
                    aria-label={`Download ${regionName(country, region)}`}
                  >
                    Download
                  </a>
                </li>
              ))}
            </ul>
          </Panel>
        </Section>
      </div>
    </Page>
  );
}

function Section({
  title,
  note,
  children,
}: {
  title: string;
  note?: string;
  children: React.ReactNode;
}) {
  return (
    <section>
      <h2 className="text-lg font-semibold">{title}</h2>
      {note && <p className="max-w-prose text-muted">{note}</p>}
      <div className="mt-2">{children}</div>
    </section>
  );
}

const SHOWN = 8;

function Trends({ trends, what }: { trends: Trend[]; what: string }) {
  return [...Map.groupBy(trends, ({ trait }) => trait)].map(
    ([trait, values]) => (
      <div key={trait} className="mt-4 first:mt-0">
        <h3 className="mb-1 font-medium">{trait}</h3>
        <Panel>
          <TrendRows trends={values.slice(0, SHOWN)} what={what} />
          {values.length > SHOWN && (
            <details className="border-t border-line">
              <summary className="cursor-pointer px-4 py-2.5 text-muted">
                {values.length - SHOWN} more
              </summary>
              <TrendRows trends={values.slice(SHOWN)} what={what} />
            </details>
          )}
        </Panel>
      </div>
    ),
  );
}

function TrendRows({ trends, what }: { trends: Trend[]; what: string }) {
  return (
    <ul className="divide-y divide-line">
      {trends.map(({ value, good, all, verdict }) => (
        <li
          key={value}
          className="grid grid-cols-[1fr_auto] gap-x-4 px-4 py-2 sm:grid-cols-[2fr_1fr_1fr]"
        >
          <span>{value}</span>
          <span className="text-right tabular-nums sm:text-left">
            {verdict === "early" ? "" : `${percent(good, all)}, `}
            {number(good)} of {number(all)}
            <span className="sr-only"> {what}</span>
          </span>
          <span
            className={`max-sm:col-span-2 ${
              verdict === "better"
                ? "text-accent-strong"
                : verdict === "worse"
                  ? "text-negative"
                  : "text-muted"
            }`}
          >
            {VERDICTS[verdict]}
          </span>
        </li>
      ))}
    </ul>
  );
}
