"use client";

import { useTransition } from "react";
import { checkFit, saveAnswer } from "@/app/actions";
import { quietButton, Source, textLink } from "@/components/ui";
import type { Answers, Check, Company, Question } from "@/data/model";
import { READS_WEB } from "@/lib/environment";
import { SEGMENTS } from "@/lib/segments";
import { FitBadge } from "./fit-badge";
import { adLibraryUrl } from "./links";
import { type Criterion, QUESTIONS, scoreFit } from "./score";

/** How good a customer this could be: five signs, the reason for every point, and what to ask. */
export function CompanyFit({
  company,
  check,
  answers,
  hasDecisionMaker,
  onChange,
}: {
  company: Company;
  check: Check | null;
  answers: Answers;
  hasDecisionMaker: boolean;
  onChange: () => void;
}) {
  const [pending, start] = useTransition();
  const run = (work: () => Promise<unknown>) =>
    start(async () => {
      await work().catch(() => {});
      onChange();
    });
  const checked = check?.status === "done";
  const fit =
    checked || Object.keys(answers).length
      ? scoreFit(
          company,
          checked ? check.evidence : [],
          answers,
          hasDecisionMaker,
        )
      : null;
  const { opener } = SEGMENTS[company.segment];
  return (
    <section className="grid gap-3">
      <div className="flex items-center gap-2">
        <h3 className="font-semibold">Do they need us?</h3>
        <FitBadge
          fit={{
            status: check?.status ?? null,
            score: fit?.score ?? null,
            priority: fit?.priority ?? null,
            adTag: false,
          }}
        />
      </div>
      {!checked && (
        <div>
          <p className="text-muted">
            {check?.status === "queued"
              ? "Reading their home page."
              : check?.status === "unavailable"
                ? `Their site could not be read: ${check.reason[0].toLowerCase()}${check.reason.slice(1)}. That says nothing about their fit.`
                : "Their site has not been checked."}
          </p>
          {READS_WEB && check?.status !== "queued" && (
            <button
              type="button"
              className={`${quietButton} mt-2`}
              disabled={pending}
              onClick={() => run(() => checkFit([company.id]))}
            >
              {check ? "Try again" : "Check fit"}
            </button>
          )}
        </div>
      )}
      {fit?.drawbacks.map((text) => (
        <p
          key={text}
          className="rounded-md bg-notice-soft px-4 py-3 text-notice"
        >
          {text}
        </p>
      ))}
      <ul className="divide-y divide-line border-y border-line">
        {(fit ?? scoreFit(company, [], answers)).criteria.map((criterion) => (
          <CriterionRow
            key={criterion.label}
            criterion={criterion}
            scored={!!fit}
            answer={criterion.question && answers[criterion.question]}
            disabled={pending}
            onAnswer={(question, answer) =>
              run(() => saveAnswer(company.id, question, answer))
            }
          >
            {criterion.question === "ads" && company.segment !== "agency" && (
              <a
                className={textLink}
                href={adLibraryUrl(company.name)}
                target="_blank"
                rel="noreferrer"
              >
                Look in Meta’s Ad Library
              </a>
            )}
          </CriterionRow>
        ))}
      </ul>
      {opener && (
        <div className="rounded-md bg-accent-soft px-4 py-3">
          <h4 className="font-semibold">Opening question</h4>
          <p>“{opener}”</p>
          <p className="mt-1 text-xs text-muted">
            Our suggestion for {SEGMENTS[company.segment].label.toLowerCase()}.
          </p>
        </div>
      )}
      <p className="text-xs text-muted">
        The points are our estimate from what their site shows. Your answers
        replace it.
      </p>
    </section>
  );
}

function CriterionRow({
  criterion: { label, points, max, reasons, question },
  scored,
  answer,
  disabled,
  onAnswer,
  children,
}: {
  criterion: Criterion;
  scored: boolean;
  answer?: "yes" | "no";
  disabled: boolean;
  onAnswer: (question: Question, answer: "yes" | "no" | null) => void;
  children: React.ReactNode;
}) {
  return (
    <li className="grid gap-1.5 py-3">
      <p className="flex justify-between gap-3 font-medium">
        {label}
        {scored && (
          <span className="shrink-0 tabular-nums">
            {points} <span className="font-normal text-muted">of {max}</span>
          </span>
        )}
      </p>
      {scored && (
        <ul className="text-muted">
          {reasons.map(({ text, evidence }) => (
            <li key={text}>
              {evidence ? (
                <details>
                  <summary className="cursor-pointer">{text}</summary>
                  <p className="break-words pl-4 text-xs">
                    Seen: “{evidence.quote}” on <Source url={evidence.url} />
                  </p>
                </details>
              ) : (
                text
              )}
            </li>
          ))}
        </ul>
      )}
      {children}
      {question && (
        <div
          role="group"
          aria-label={QUESTIONS[question]}
          className="flex flex-wrap items-center gap-2"
        >
          <span className="flex-1">{QUESTIONS[question]}</span>
          {(["yes", "no"] as const).map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={answer === value}
              disabled={disabled}
              onClick={() =>
                // Pressing the chosen answer again takes it back.
                onAnswer(question, answer === value ? null : value)
              }
              className={`h-9 w-14 rounded-md border font-medium ${
                answer === value
                  ? "border-accent bg-accent text-white"
                  : "border-line bg-surface hover:bg-subtle"
              }`}
            >
              {value === "yes" ? "Yes" : "No"}
            </button>
          ))}
        </div>
      )}
    </li>
  );
}
