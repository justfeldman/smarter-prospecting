import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { NextStep, Page, Panel, quietButton } from "@/components/ui";
import type { Stage } from "@/data/model";
import { store } from "@/data/store";
import { today } from "@/data/today";
import { isDue, PINS, pinOf } from "@/features/outreach/plan";
import { PinIcon } from "@/features/outreach/pin-icon";
import { COUNTRIES } from "@/lib/countries";

export const metadata: Metadata = { title: "Clients" };

const GROUPS: [Stage, string][] = [
  ["client", "Clients"],
  ["meeting", "Meeting booked"],
  ["replied", "They replied"],
  ["contacted", "Waiting for an answer"],
];
/** The step that moves somebody up, given how far anybody has come. */
const NEXT: Partial<Record<Stage | "none", [string, string, string]>> = {
  none: [
    "Nobody has been contacted yet. The first call, visit or message puts them here.",
    "Open To do",
    "/go",
  ],
  contacted: [
    "Nobody has answered yet. When somebody does, write down what they said.",
    "Check in",
    "/check-in",
  ],
  replied: [
    "Somebody answered. Open their card below and offer a time to meet.",
    "Open To do",
    "/go",
  ],
  meeting: [
    "After the meeting, write down what came of it. A yes makes them a client.",
    "Check in",
    "/check-in",
  ],
};

/** Everybody we are in touch with, from clients down to first emails. */
export default async function ClientsPage() {
  await connection();
  const saved = await store();
  const pipelines = await saved.pipelines();
  const summaries = await saved.summaries();
  const companies = await saved.savedCompanies();
  const now = today();
  const shown = GROUPS.map(([stage, title]) => ({
    stage,
    title,
    group: companies
      .filter(({ id }) => pipelines[id]?.stage === stage)
      .toSorted((a, b) =>
        (pipelines[a.id].followUp ?? "9").localeCompare(
          pipelines[b.id].followUp ?? "9",
        ),
      ),
  })).filter(({ group }) => group.length);
  const next = NEXT[shown[0]?.stage ?? "none"];
  return (
    <Page
      title="Clients and relationships"
      intro="Everyone you are in touch with, who the person is, and what comes next."
      action={
        <Link href="/email/campaign" className={quietButton}>
          Open the campaign
        </Link>
      }
    >
      <div className="grid gap-6">
        {next && (
          <NextStep href={next[2]} action={next[1]}>
            {next[0]}
          </NextStep>
        )}
        {shown.map(({ stage, title, group }) => {
          return (
            <section key={stage}>
              <h2 className="mb-2 font-semibold">
                {title}{" "}
                <span className="font-normal tabular-nums text-muted">
                  {group.length}
                </span>
              </h2>
              <Panel>
                <ul className="divide-y divide-line">
                  {group.map((company) => {
                    const pipeline = pipelines[company.id];
                    const lead = summaries[company.id]?.lead;
                    const pin = pinOf(pipeline);
                    return (
                      <li
                        key={company.id}
                        className="grid gap-x-4 px-4 py-2.5 md:grid-cols-3"
                      >
                        <div className="flex gap-3">
                          <PinIcon kind={pin} color={PINS[pin].color} />
                          <div className="min-w-0">
                            <Link
                              href={`/companies/${company.id}`}
                              className="font-medium hover:underline"
                            >
                              {company.name}
                            </Link>
                            <p className="text-muted">
                              {[company.city, COUNTRIES[company.country].label]
                                .filter(Boolean)
                                .join(", ")}
                            </p>
                          </div>
                        </div>
                        <div className="min-w-0 break-words">
                          <p>{lead?.name ?? "Nobody named yet"}</p>
                          <p className="text-muted">
                            {[
                              lead?.title,
                              lead?.phone ?? company.phone,
                              lead?.email ?? company.email,
                            ]
                              .filter(Boolean)
                              .join(", ")}
                          </p>
                        </div>
                        <p
                          className={
                            isDue(pipeline, now) ? "text-negative" : ""
                          }
                        >
                          {pipeline.followUp
                            ? `Next step ${pipeline.followUp}${isDue(pipeline, now) ? ", due" : ""}`
                            : "No next step set"}
                          {pipeline.tries > 0 && (
                            <span className="block text-muted">
                              {pipeline.tries}{" "}
                              {pipeline.tries === 1 ? "try" : "tries"} so far
                            </span>
                          )}
                        </p>
                      </li>
                    );
                  })}
                </ul>
              </Panel>
            </section>
          );
        })}
      </div>
    </Page>
  );
}
