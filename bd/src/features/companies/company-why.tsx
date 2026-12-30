import { Source, textLink } from "@/components/ui";
import type { CompanyRecord } from "@/data/model";
import { canDecide } from "@/data/seniority";
import { scoreFit } from "@/features/fit/score";

const REASONS = 5;
const NEWS = 3;

/** Why this could be a customer, in a few lines, each with the page it was seen on. */
export function CompanyWhy({ record }: { record: CompanyRecord }) {
  const { company, check, answers, contacts, research } = record;
  const findings = research?.status === "done" ? research.findings : null;
  const isKnown = check?.status === "done" || Object.keys(answers).length > 0;
  const fit = scoreFit(
    company,
    check?.status === "done" ? check.evidence : [],
    answers,
    contacts.some(({ title }) => canDecide(title)),
  );
  const reasons = fit.criteria
    .filter(({ points }) => isKnown && points > 0)
    .toSorted((a, b) => b.points / b.max - a.points / a.max)
    .flatMap(({ reasons }) => reasons)
    .slice(0, REASONS);
  const warnings = [
    ...fit.drawbacks,
    findings?.movedTo &&
      `The listed address now leads to ${findings.movedTo}. Check who owns the company.`,
    findings?.refusesEmail &&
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
      {reasons.length > 0 ? (
        <ul className="grid gap-1.5">
          {reasons.map(({ text, evidence }) => (
            <li key={text}>
              {evidence ? (
                <details>
                  <summary className="cursor-pointer">{text}</summary>
                  <p className="break-words text-xs text-muted">
                    Seen: “{evidence.quote}” on <Source url={evidence.url} />
                  </p>
                </details>
              ) : (
                <span className="pl-3.5">{text}</span>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted">
          {check?.status === "unavailable"
            ? `Their website could not be read: ${check.reason[0].toLowerCase()}${check.reason.slice(1)}. That says nothing about them.`
            : check?.status === "queued"
              ? "Reading their home page."
              : isKnown
                ? "Their website shows no sign that they need ads."
                : "Nobody has read their website yet. Open the score below to start."}
        </p>
      )}
      {findings?.about && (
        <blockquote>
          “{findings.about.text}”{" "}
          <span className="text-xs">
            <Source url={findings.about.url} />
          </span>
        </blockquote>
      )}
      {findings && findings.news.length > 0 && (
        <ul className="grid gap-1">
          {findings.news.slice(0, NEWS).map(({ title, url, date }) => (
            <li key={url}>
              <span className="tabular-nums text-muted">{date}</span>{" "}
              <a
                className={textLink}
                href={url}
                target="_blank"
                rel="noreferrer"
              >
                {title}
              </a>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
