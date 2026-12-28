"use client";

import { useTransition } from "react";
import { research as startResearch } from "@/app/actions";
import { quietButton, Source, textLink } from "@/components/ui";
import type { Company, Contact, Findings, Research } from "@/data/model";
import { pitchFor } from "@/lib/industries";

/** What the company's website says, each part with its page, and what we make of it. */
export function CompanyResearch({
  company,
  research,
  contacts,
  onChange,
}: {
  company: Company;
  research: Research | null;
  contacts: Contact[];
  onChange: () => void;
}) {
  const [pending, start] = useTransition();
  const pitch = pitchFor(company.industry);
  const findings = research?.status === "done" ? research.findings : null;
  const search = `https://news.google.com/search?q=${encodeURIComponent(
    `"${company.name}"`,
  )}`;
  return (
    <section className="grid gap-4">
      <div>
        <h3 className="font-semibold">Research</h3>
        <Status research={research} />
        {research?.status !== "queued" && (
          <button
            type="button"
            disabled={pending}
            className={`${quietButton} mt-2`}
            onClick={() =>
              start(async () => {
                await startResearch([company.id], true).catch(() => {});
                onChange();
              })
            }
          >
            {research ? "Research again" : "Research this company"}
          </button>
        )}
      </div>

      {findings && <Reading findings={findings} contacts={contacts} />}

      {(!!findings?.signals.length || pitch) && (
        <div className="grid gap-3 rounded-md bg-accent-soft px-4 py-3">
          <h4 className="font-semibold">Where AI may help</h4>
          {findings?.signals.map((signal) => (
            <div key={signal.label}>
              <p className="font-medium">{signal.label}</p>
              <p>{signal.why}</p>
              <p className="text-xs text-muted">
                Their site: “{signal.quote}” <Source url={signal.url} />
              </p>
            </div>
          ))}
          {!findings?.signals.length && <p>{pitch}</p>}
          <p className="text-xs text-muted">
            {findings?.signals.length
              ? "The quotes are theirs. What they may mean is our reading, so ask before you assume."
              : "Our starting point for this industry, and not something we found about this company."}
          </p>
        </div>
      )}

      <div>
        <h4 className="font-semibold">News</h4>
        {findings?.news.length ? (
          <ul className="grid gap-1">
            {findings.news.map((item) => (
              <li key={item.url}>
                <span className="tabular-nums text-muted">{item.date}</span>{" "}
                <a
                  className={textLink}
                  href={item.url}
                  target="_blank"
                  rel="noreferrer"
                >
                  {item.title}
                </a>
              </li>
            ))}
          </ul>
        ) : (
          findings && (
            <p className="text-muted">
              No dated news from the last 18 months on the pages we read.
            </p>
          )
        )}
        <a className={textLink} href={search} target="_blank" rel="noreferrer">
          Search Google News
        </a>
      </div>
    </section>
  );
}

function Status({ research }: { research: Research | null }) {
  switch (research?.status) {
    case undefined:
      return <p className="text-muted">Not researched yet.</p>;
    case "queued":
      return (
        <p role="status" className="text-muted">
          Reading their website. This usually takes under a minute.
        </p>
      );
    case "unavailable":
      return (
        <p className="text-muted">
          Not researched: {lowerFirst(research.reason)}. Tried{" "}
          {research.at.slice(0, 10)}.
        </p>
      );
    case "done": {
      const { pages } = research.findings;
      return (
        <details className="text-muted">
          <summary className="cursor-pointer">
            Read {pages.length} {pages.length === 1 ? "page" : "pages"} of their
            website on {research.at.slice(0, 10)}
          </summary>
          <ul>
            {pages.map((url) => (
              <li key={url}>
                <Source url={url} />
              </li>
            ))}
          </ul>
        </details>
      );
    }
  }
}

function Reading({
  findings,
  contacts,
}: {
  findings: Omit<Findings, "people">;
  contacts: Contact[];
}) {
  const emails = findings.emails.filter(
    ({ address }) => !contacts.some((contact) => contact.email === address),
  );
  const warnings = [
    findings.movedTo &&
      `The listed address now leads to ${findings.movedTo}. Check who owns the company.`,
    !findings.namesCompany &&
      "The site does not mention this company’s name. Check that it is the right one.",
    findings.refusesEmail &&
      `Do not send marketing email. Their site says: “${findings.refusesEmail.text}”`,
  ].filter(Boolean);
  return (
    <>
      {warnings.length > 0 && (
        <ul className="grid gap-1 rounded-md bg-notice-soft px-4 py-3 text-notice">
          {warnings.map((text) => (
            <li key={text as string}>{text}</li>
          ))}
        </ul>
      )}
      {findings.about && (
        <div>
          <h4 className="font-semibold">In their words</h4>
          <blockquote>“{findings.about.text}”</blockquote>
          <p className="text-xs">
            <Source url={findings.about.url} />
          </p>
        </div>
      )}
      {emails.length > 0 && (
        <div>
          <h4 className="font-semibold">Other email addresses on their site</h4>
          <ul>
            {emails.map(({ address, url }) => (
              <li key={address} className="break-words">
                {address}{" "}
                <span className="text-xs">
                  <Source url={url} />
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}

const lowerFirst = (text: string) => text[0].toLowerCase() + text.slice(1);
