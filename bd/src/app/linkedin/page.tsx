import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Page, Panel, textLink } from "@/components/ui";
import type { LinkedInMessage } from "@/data/model";
import { store } from "@/data/store";
import { FitBadge } from "@/features/fit/fit-badge";
import { InvitationEditor } from "@/features/linkedin/editor";
import { resultsOf } from "@/features/linkedin/pick";
import { PrepareForm } from "@/features/linkedin/prepare-form";
import { LINKEDIN_STATUS } from "@/features/linkedin/write";

export const metadata: Metadata = { title: "LinkedIn" };

const RESULTS = [
  ["sent", "Written to"],
  ["accepted", "Accepted"],
  ["replied", "Replied"],
  ["meetings", "Meetings"],
] as const;

/** Read and approve the messages here. Sending is done by hand, from Reach out on the phone. */
export default async function LinkedInPage() {
  await connection();
  const saved = await store();
  const messages = await saved.linkedIn();
  const names = await saved.names(Object.keys(messages));
  const fits = await saved.fits();
  const results = resultsOf(messages, await saved.allTouches());
  const of = (...statuses: LinkedInMessage["status"][]) =>
    Object.entries(messages)
      .filter(([, { status }]) => statuses.includes(status))
      .toSorted(([, a], [, b]) => b.at.localeCompare(a.at));
  const drafts = of("draft").toSorted(
    ([a], [b]) => (fits[b]?.score ?? -1) - (fits[a]?.score ?? -1),
  );
  const approved = of("approved");
  const later = of("accepted", "sent", "done");
  return (
    <Page
      section="reach"
      title="Approve LinkedIn messages"
      intro="Approve messages here, then send them by hand from Reach out on your phone. Nothing is read from LinkedIn or sent by the app."
    >
      <div className="grid gap-8">
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {RESULTS.map(([key, label]) => (
            <div key={key}>
              <dt className="text-muted">{label}</dt>
              <dd className="text-2xl font-semibold tabular-nums">
                {results[key]}
              </dd>
            </div>
          ))}
        </dl>
        <section className="grid gap-2">
          <h2 className="font-semibold">Prepare messages</h2>
          <p className="max-w-prose text-muted">
            Picks people who run the company or its marketing, best fit first.
            Free LinkedIn accounts can add a note to only five invitations a
            month, so start with the best.
          </p>
          <PrepareForm />
        </section>
        <Cards title="Read and approve" all={drafts} />
        <Cards title="Ready to send" all={approved} />
        {later.length > 0 && (
          <section>
            <h2 className="mb-2 font-semibold">Sent</h2>
            <Panel>
              <ul className="divide-y divide-line">
                {later.map(([id, { person, status, at }]) => (
                  <li key={id} className="px-4 py-2.5">
                    <span className="font-medium">{person}</span>,{" "}
                    <Link href={`/companies/${id}`} className={textLink}>
                      {names[id]}
                    </Link>
                    <span className="block text-muted">
                      {LINKEDIN_STATUS[status]}, {at.slice(0, 10)}
                    </span>
                  </li>
                ))}
              </ul>
            </Panel>
          </section>
        )}
      </div>
    </Page>
  );

  function Cards({ title, all }: { title: string; all: typeof drafts }) {
    if (!all.length) return null;
    return (
      <section>
        <h2 className="mb-2 font-semibold">
          {title} ({all.length})
        </h2>
        <ul className="grid gap-4 lg:grid-cols-2">
          {all.map(([id, message]) => (
            <li
              key={id + message.at}
              className="min-w-0 rounded-lg border border-line bg-surface p-4"
            >
              <div className="mb-3 flex items-start justify-between gap-2">
                <p className="min-w-0">
                  <strong className="font-semibold">{message.person}</strong>
                  <span className="block text-muted">
                    {message.title && `${message.title}, `}
                    <Link href={`/companies/${id}`} className={textLink}>
                      {names[id]}
                    </Link>
                  </span>
                </p>
                <FitBadge fit={fits[id]} />
              </div>
              <InvitationEditor
                companyId={id}
                company={names[id]}
                message={message}
                fit={fits[id]}
              />
            </li>
          ))}
        </ul>
      </section>
    );
  }
}
