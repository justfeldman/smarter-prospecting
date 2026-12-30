import { backups } from "@platform/backup.ts";
import { AddFile } from "@/features/team/data-tools";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Page, Panel, textLink } from "@/components/ui";
import type { OutreachKind } from "@/data/model";
import { workspace } from "@/data/store";
import { OUTREACH } from "@/features/outreach/plan";
import { AccountForm } from "@/features/team/account-form";
import { Invite, PersonActions, SignOut } from "@/features/team/people";
import { hasAccounts } from "@platform/accounts.ts";
import { latestSteps, progress } from "@platform/progress.ts";
import { appUrl } from "@platform/session.ts";

export const metadata: Metadata = { title: "Team" };

const PERIODS = { "7": "Last 7 days", "30": "Last 30 days", all: "All time" };
type Period = keyof typeof PERIODS;
const STEPS = 30;

const COUNTS = [
  ["companies", "Companies contacted"],
  ["emails", "Emails"],
  ["calls", "Calls"],
  ["visits", "Visits"],
  ["messages", "Direct messages"],
  ["talks", "Conversations"],
  ["replies", "Replies"],
  ["meetings", "Meetings"],
  ["clients", "New clients"],
] as const;

const moment = (at: string) => `${at.slice(0, 16).replace("T", " ")} UTC`;

export default async function TeamPage({ searchParams }: PageProps<"/team">) {
  await connection();
  const { database, session } = await workspace();
  const wanted = String((await searchParams).period ?? "7");
  const period = (Object.hasOwn(PERIODS, wanted) ? wanted : "7") as Period;
  const since = new Date(
    period === "all" ? 0 : new Date().getTime() - Number(period) * 86_400_000,
  );
  const withAccounts = await hasAccounts(database);
  const people = await progress(database, session, since.toISOString());
  const steps = await latestSteps(database, session, STEPS);
  const me = people.find(({ userId }) => userId === session.userId);
  const isOwner = session.role === "owner";
  const [copy] = isOwner && appUrl() ? await backups() : [];
  return (
    <Page
      title="Team"
      intro={
        isOwner
          ? "Who works here, and how it is going."
          : "Your account and your progress. The owner sees this too."
      }
    >
      <div className="grid gap-6">
        <Section title="Your account">
          {withAccounts ? (
            <p className="flex flex-wrap items-center gap-x-4">
              <span className="min-w-0 break-words">
                Signed in as{" "}
                <strong className="font-semibold">{me?.name}</strong>,{" "}
                {me?.email}
              </span>
              <SignOut />
            </p>
          ) : (
            <>
              <p className="mb-4 max-w-prose">
                You do not need one: the app works without it, on this computer
                only. Make an account when somebody else joins. After that,
                everybody signs in, and what you did so far stays under your
                name.
              </p>
              <AccountForm kind="first" />
            </>
          )}
        </Section>
        {withAccounts && isOwner && (
          <Section title="Invite somebody">
            <Invite />
            {!appUrl() && (
              <p className="mt-3 max-w-prose text-notice">
                This copy of the app answers only on this computer, so the link
                works only here. For somebody elsewhere, the app has to run
                online first. The README says how.
              </p>
            )}
          </Section>
        )}
        {isOwner && appUrl() && (
          <Section title="Your data">
            <div className="grid gap-4">
              <p className="max-w-prose">
                Bring in the businesses and research you already have. What is
                here stays as it is.
              </p>
              <AddFile />
              <p className="max-w-prose text-muted">
                {copy
                  ? `A copy is made every night. The latest is from ${moment(copy.at)}, ${Math.ceil(copy.bytes / 2 ** 20)} MB. Mailbox passwords are not in it. `
                  : "A copy is made every night. The first one appears here tomorrow at the latest. "}
                {copy && (
                  <a href="/api/backup" className={textLink} download>
                    Download the latest copy
                  </a>
                )}
              </p>
            </div>
          </Section>
        )}
        <section>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">Progress</h2>
            <nav aria-label="Period" className="flex gap-4">
              {Object.entries(PERIODS).map(([key, label]) => (
                <Link
                  key={key}
                  href={`/team?period=${key}`}
                  aria-current={key === period ? "page" : undefined}
                  className={`flex min-h-10 items-center ${key === period ? "font-semibold" : "text-muted underline underline-offset-4"}`}
                >
                  {label}
                </Link>
              ))}
            </nav>
          </div>
          <Panel>
            <ul className="divide-y divide-line">
              {people.map((person) => (
                <li key={person.userId} className="p-4">
                  <p>
                    <strong className="font-semibold">{person.name}</strong>
                    <span className="text-muted">
                      {person.role === "owner" ? ", owner" : ""}
                      {person.lastSeen
                        ? `. Last here ${moment(person.lastSeen)}`
                        : ""}
                    </span>
                  </p>
                  <dl className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-6">
                    {COUNTS.map(([key, label]) => (
                      <div key={key}>
                        <dt className="text-muted">{label}</dt>
                        <dd className="text-lg font-semibold tabular-nums">
                          {person[key].toLocaleString("en-CA")}
                        </dd>
                      </div>
                    ))}
                  </dl>
                  {isOwner && person.userId !== session.userId && (
                    <div className="mt-2">
                      <PersonActions
                        userId={person.userId}
                        name={person.name}
                      />
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </Panel>
          <p className="mt-2 text-muted">
            Counted from what was sent or logged in the app. A reply counts for
            the person whose mailbox it came to.
          </p>
        </section>
        <section>
          <h2 className="mb-2 font-semibold">Latest</h2>
          {steps.length ? (
            <Panel>
              <ul className="divide-y divide-line">
                {steps.map((step, index) => (
                  <li
                    key={index}
                    className="grid gap-x-4 px-4 py-2 sm:grid-cols-[10rem_1fr]"
                  >
                    <time
                      dateTime={step.at}
                      className="tabular-nums text-muted"
                    >
                      {moment(step.at)}
                    </time>
                    <span className="min-w-0 break-words">
                      {step.name}: {OUTREACH[step.kind as OutreachKind].done},{" "}
                      <Link
                        className={textLink}
                        href={`/companies/${step.companyId}`}
                      >
                        {step.company}
                      </Link>
                    </span>
                  </li>
                ))}
              </ul>
            </Panel>
          ) : (
            <p className="text-muted">
              Nothing yet. Emails, calls, messages, replies and meetings appear
              here.
            </p>
          )}
        </section>
      </div>
    </Page>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section>
      <h2 className="mb-2 font-semibold">{title}</h2>
      <Panel>
        <div className="p-4">{children}</div>
      </Panel>
    </section>
  );
}
