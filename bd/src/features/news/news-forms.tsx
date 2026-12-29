"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { getNews, notThem, testWebsite } from "@/app/reader-actions";
import { Button, control, Source } from "@/components/ui";
import type { Trace } from "@/features/research/trace";

/** Starts a reading, and keeps the page current while anything is being read. */
export function GetNews({
  step,
  busy,
}: {
  step: string | null;
  busy: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  useEffect(() => {
    if (!busy) return;
    const timer = setInterval(() => router.refresh(), 3000);
    return () => clearInterval(timer);
  }, [busy, router]);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button
        disabled={pending || !!step}
        onClick={() => start(() => getNews())}
      >
        Get the latest news
      </Button>
      <p role="status" className="text-muted">
        {step && `${step}. This takes about a minute.`}
      </p>
    </div>
  );
}

export function NotThem({ id, company }: { id: string; company: string }) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      aria-label={`This is not about ${company}`}
      className="min-h-6 underline underline-offset-4 hover:text-ink"
      onClick={() => start(() => notThem(id))}
    >
      Not them
    </button>
  );
}

const MAIL = {
  yes: "Kept. The domain has a mail server.",
  no: "The domain takes no email.",
  unknown: "Kept. We could not look up the mail server.",
} as const;

/** Reads one website and shows each step, to check how it is done. */
export function TestWebsite() {
  const [pending, start] = useTransition();
  const [trace, setTrace] = useState<Trace | null>(null);
  const [failed, setFailed] = useState(false);
  return (
    <>
      <form
        className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]"
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          start(async () => {
            setFailed(false);
            setTrace(null);
            await testWebsite(data).then(setTrace, () => setFailed(true));
          });
        }}
      >
        <input
          name="website"
          required
          aria-label="Website"
          placeholder="Website, such as quillmont.example"
          className={control}
        />
        <input
          name="name"
          aria-label="Name of the business"
          placeholder="Name of the business"
          className={control}
        />
        <Button type="submit" disabled={pending}>
          {pending ? "Reading" : "Read it"}
        </Button>
      </form>
      {failed && (
        <p role="alert" className="mt-3 text-negative">
          That did not work. Try again.
        </p>
      )}
      {trace && (
        <div className="mt-4 grid gap-4">
          {trace.problem && (
            <p role="alert" className="text-negative">
              {trace.problem}
            </p>
          )}
          {trace.steps.length > 0 && (
            <div>
              <h3 className="font-semibold">Requests, in order</h3>
              <ol className="mt-1 list-decimal pl-6">
                {trace.steps.map(({ url, outcome }, index) => (
                  <li key={index} className="break-words py-0.5">
                    <span className="break-all">{url}</span>
                    <span className="text-muted">. {outcome}</span>
                  </li>
                ))}
              </ol>
            </div>
          )}
          {trace.findings && (
            <>
              <div>
                <h3 className="font-semibold">Email addresses</h3>
                {trace.emails.length ? (
                  <ul className="mt-1 divide-y divide-line">
                    {trace.emails.map(({ address, url, problem, mail }) => (
                      <li key={address} className="py-1.5">
                        <span className="break-all font-medium">{address}</span>
                        <p className="text-muted">
                          {problem
                            ? `Left out. ${problem}.`
                            : mail && MAIL[mail]}{" "}
                          <Source url={url} />
                        </p>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-muted">The pages we read show none.</p>
                )}
              </div>
              <div>
                <h3 className="font-semibold">People with a job title</h3>
                {trace.findings.people.length ? (
                  <ul className="mt-1 divide-y divide-line">
                    {trace.findings.people.map((person) => (
                      <li key={person.name} className="py-1.5">
                        {person.name}, {person.title}
                        {person.email && `, ${person.email}`}{" "}
                        <Source url={person.url} />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-muted">The pages we read name nobody.</p>
                )}
              </div>
              {trace.findings.refusesEmail && (
                <p className="font-medium text-negative">
                  Do not send marketing email. The site says: “
                  {trace.findings.refusesEmail.text}”
                </p>
              )}
              {!trace.findings.namesCompany && (
                <p className="text-notice">
                  The site never names this business, so it may belong to
                  somebody else.
                </p>
              )}
            </>
          )}
        </div>
      )}
    </>
  );
}
