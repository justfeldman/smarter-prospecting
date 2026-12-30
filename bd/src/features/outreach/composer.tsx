"use client";

import { useId, useState, useTransition } from "react";
import { sendCompanyEmail, sendTestEmail } from "@/app/actions";
import { Button, control, textLink } from "@/components/ui";
import type { CompanyRecord, Sender } from "@/data/model";
import { COUNTRIES, type Country, COUNTRY_KEYS } from "@/lib/countries";
import { nextFollowUp } from "./plan";
import {
  type Draft,
  gmailUrl,
  REASONS,
  type Reason,
  TEMPLATES,
  writeDraft,
} from "./templates";

/** The four templates. Pressing one writes the email. */
function Templates({
  chosen,
  onChoose,
}: {
  chosen: number | null;
  onChoose: (index: number) => void;
}) {
  return (
    <div
      role="group"
      aria-label="Template"
      className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,11rem),1fr))] gap-2"
    >
      {TEMPLATES.map(({ name, use }, index) => (
        <button
          key={name}
          type="button"
          aria-pressed={chosen === index}
          onClick={() => onChoose(index)}
          className={`rounded-md border px-3 py-2 text-left ${
            chosen === index
              ? "border-accent bg-accent-soft"
              : "border-line bg-surface hover:bg-subtle"
          }`}
        >
          <strong className="block font-semibold">
            Template {index + 1}: {name}
          </strong>
          <span className="text-muted">{use}</span>
        </button>
      ))}
    </div>
  );
}

function Fields({
  draft,
  onChange,
}: {
  draft: Draft;
  onChange: (draft: Draft) => void;
}) {
  const id = useId();
  return (
    <>
      <label htmlFor={`${id}-subject`} className="font-medium">
        Subject
      </label>
      <input
        id={`${id}-subject`}
        className={control}
        value={draft.subject}
        maxLength={200}
        onChange={(event) =>
          onChange({ ...draft, subject: event.target.value })
        }
      />
      <label htmlFor={`${id}-body`} className="font-medium">
        Message
      </label>
      <textarea
        id={`${id}-body`}
        className={`${control} h-96 py-2 leading-relaxed`}
        value={draft.body}
        onChange={(event) => onChange({ ...draft, body: event.target.value })}
      />
    </>
  );
}

type Result = { error: string } | { sentTo: string };

function Outcome({ result }: { result: Result | null }) {
  if (!result) return null;
  return "error" in result ? (
    <p role="alert" className="text-negative">
      {result.error}
    </p>
  ) : (
    <p role="status" className="font-medium text-positive">
      Sent to {result.sentTo}.
    </p>
  );
}

/** Tries a template on yourself: you are the customer and the sender. */
export function TestEmail({
  sender,
  connected,
}: {
  sender: Sender | null;
  connected: boolean;
}) {
  const [country, setCountry] = useState<Country>("AU");
  const [chosen, setChosen] = useState<number | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [pending, start] = useTransition();
  if (!sender)
    return (
      <p className="text-muted">
        Fill in “About you” first. The templates use it.
      </p>
    );
  const write = (index: number, market: Country) => {
    setChosen(index);
    setResult(null);
    setDraft(
      writeDraft(
        TEMPLATES[index],
        { name: sender.business, segment: "other", country: market },
        { name: sender.name },
        sender,
      ),
    );
  };
  return (
    <div className="grid gap-3">
      <label className="flex flex-wrap items-center gap-2">
        Write it for
        <select
          className={control}
          value={country}
          onChange={(event) => {
            const next = event.target.value as Country;
            setCountry(next);
            if (chosen !== null) write(chosen, next);
          }}
        >
          {COUNTRY_KEYS.map((key) => (
            <option key={key} value={key}>
              {COUNTRIES[key].label}
            </option>
          ))}
        </select>
      </label>
      <Templates chosen={chosen} onChoose={(index) => write(index, country)} />
      {draft && (
        <>
          <p>
            To <strong className="font-semibold">{sender.email}</strong>
          </p>
          <Fields draft={draft} onChange={setDraft} />
          <div className="flex flex-wrap items-center gap-3">
            <Button
              disabled={pending || !connected}
              onClick={() =>
                start(async () => {
                  setResult(null);
                  const { error } = await sendTestEmail(draft);
                  setResult(error ? { error } : { sentTo: sender.email });
                })
              }
            >
              {pending ? "Sending" : "Send to myself"}
            </Button>
            <a
              className={textLink}
              href={gmailUrl(sender.email, draft)}
              target="_blank"
              rel="noreferrer"
            >
              Open in Gmail instead
            </a>
          </div>
          {!connected && (
            <p className="text-muted">
              Connect your email above to send from here.
            </p>
          )}
          <Outcome result={result} />
        </>
      )}
    </div>
  );
}

/** Writes to somebody at a company, and logs it when it is sent. */
export function CompanyEmail({
  record,
  todayName,
  onChange,
}: {
  record: CompanyRecord;
  todayName: string;
  onChange: () => void;
}) {
  const { company, contacts, sender, pipeline, research } = record;
  const people = [
    ...contacts.filter(({ email, doNotEmail }) => email && !doNotEmail),
    ...(company.email && !contacts.some(({ email }) => email === company.email)
      ? [{ id: "company", name: "", email: company.email }]
      : []),
  ];
  const [to, setTo] = useState(people[0]?.id ?? "");
  const tries = pipeline?.tries ?? 0;
  const [chosen, setChosen] = useState<number | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [reason, setReason] = useState<Reason | "">("");
  const [result, setResult] = useState<Result | null>(null);
  const [pending, start] = useTransition();
  const person = people.find(({ id }) => id === to) ?? people[0];
  const refuses =
    (research?.status === "done" && research.findings.refusesEmail) ||
    contacts.some(({ doNotEmail }) => doNotEmail);

  const title = <h3 className="font-semibold">Write an email</h3>;
  if (refuses || !person || !sender || pipeline?.stage === "notFit")
    return (
      <section className="grid gap-1">
        {title}
        <p className={refuses ? "font-medium text-negative" : "text-muted"}>
          {refuses
            ? "This company refuses marketing email. Call them instead."
            : pipeline?.stage === "notFit"
              ? "You marked this company as not a fit."
              : !person
                ? "No email address is known. Research the company or add a contact."
                : "Fill in “About you” on the Email page first."}
        </p>
      </section>
    );

  const write = (index: number, recipient = person) => {
    setChosen(index);
    setResult(null);
    setDraft(
      writeDraft(
        TEMPLATES[index],
        company,
        recipient.name ? recipient : null,
        sender,
      ),
    );
  };
  return (
    <section className="grid grid-cols-[minmax(0,1fr)] gap-3">
      {title}
      <label className="flex flex-wrap items-center gap-2">
        To
        <select
          className={`${control} min-w-0 max-w-full`}
          value={person.id}
          onChange={(event) => {
            setTo(event.target.value);
            const next = people.find(({ id }) => id === event.target.value);
            if (chosen !== null && next) write(chosen, next);
          }}
        >
          {people.map(({ id, name, email }) => (
            <option key={id} value={id}>
              {[name, email].filter(Boolean).join(", ")}
            </option>
          ))}
        </select>
      </label>
      {tries > 0 && tries < TEMPLATES.length && (
        <p className="text-muted">
          {tries} {tries === 1 ? "try" : "tries"} so far, so template{" "}
          {tries + 1} is next.
        </p>
      )}
      <Templates chosen={chosen} onChoose={(index) => write(index)} />
      {draft && (
        <>
          <Fields draft={draft} onChange={setDraft} />
          <label className="grid grid-cols-[minmax(0,1fr)] gap-1">
            <span className="font-medium">
              Why may you email them?{" "}
              <span className="font-normal text-muted">
                The law in {COUNTRIES[company.country].label} asks for a reason
                you can prove. We keep it with the email.
              </span>
            </span>
            <select
              className={control}
              value={reason}
              onChange={(event) => setReason(event.target.value as Reason)}
            >
              <option value="">Choose a reason</option>
              {Object.entries(REASONS).map(([key, text]) => (
                <option key={key} value={key}>
                  {text}
                </option>
              ))}
            </select>
          </label>
          <div>
            <Button
              disabled={pending || !reason}
              onClick={() =>
                start(async () => {
                  setResult(null);
                  const { error } = await sendCompanyEmail(
                    company.id,
                    person.email!,
                    draft,
                    reason as Reason,
                    nextFollowUp("email", tries, todayName),
                  );
                  setResult(error ? { error } : { sentTo: person.email! });
                  if (error) return;
                  setDraft(null);
                  setChosen(null);
                  onChange();
                })
              }
            >
              {pending ? "Sending" : `Send to ${person.email}`}
            </Button>
          </div>
        </>
      )}
      <Outcome result={result} />
    </section>
  );
}
