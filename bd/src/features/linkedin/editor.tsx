"use client";

import { useState, useTransition } from "react";
import {
  prepareLinkedIn,
  removeLinkedIn,
  saveInvitation,
} from "@/app/linkedin-actions";
import {
  Button,
  control,
  quietButton,
  Source,
  textLink,
} from "@/components/ui";
import type { Contact, FitSummary, LinkedInMessage } from "@/data/model";
import { LINKEDIN_STATUS, LONGEST, personUrl, SHORT } from "./write";

const FAILED = "That was not saved. Try again.";

/** Runs an action, and says what went wrong. */
export function useAction(onDone: () => void = () => {}) {
  const [pending, start] = useTransition();
  const [problem, setProblem] = useState("");
  const run = (work: () => Promise<{ error?: string } | void>) =>
    start(async () => {
      try {
        const result = await work();
        setProblem(result?.error ?? "");
        if (!result?.error) onDone();
      } catch {
        setProblem(FAILED);
      }
    });
  return { pending, problem, run };
}

/** Why this company, and why now if there is news. What we conclude is worded as a guess. */
export function Found({
  angle,
  fit,
}: Pick<LinkedInMessage, "angle"> & { fit?: FitSummary }) {
  return (
    <div>
      <h3 className="font-medium">What we found</h3>
      {fit?.adTag && (
        <p>Their website carries an ad tag, so they may be paying for ads.</p>
      )}
      <FoundWords angle={angle} />
    </div>
  );
}

function FoundWords({ angle }: Pick<LinkedInMessage, "angle">) {
  return angle ? (
    <div className="text-muted">
      <p className="line-clamp-4 break-words text-ink">{angle.text}</p>
      <Source url={angle.url} />
    </div>
  ) : (
    <p className="text-muted">
      No recent news, so the message says only who they are.
    </p>
  );
}

/** Read the message, change it, approve it. After that it waits on the phone. */
export function InvitationEditor({
  companyId,
  company,
  message,
  fit,
  onChange,
}: {
  companyId: string;
  company: string;
  message: LinkedInMessage;
  fit?: FitSummary;
  onChange?: () => void;
}) {
  const [text, setText] = useState(message.text);
  const [link, setLink] = useState(message.profileUrl ?? "");
  const { pending, problem, run } = useAction(onChange);
  const isApproved = message.status === "approved";
  const isSame = text === message.text && link === (message.profileUrl ?? "");
  return (
    <div className="grid gap-3">
      <Found angle={message.angle} fit={fit} />
      <div className="grid gap-1">
        <textarea
          aria-label={`Message to ${message.person}`}
          rows={4}
          maxLength={LONGEST}
          className={`${control} h-auto! w-full py-2 leading-snug`}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <p
          className={`tabular-nums ${text.length > SHORT ? "text-notice" : "text-muted"}`}
        >
          {text.length} of {SHORT} characters
          {text.length > SHORT &&
            ". LinkedIn may cut this off, unless your account allows 300"}
        </p>
      </div>
      <div className="grid gap-1">
        <input
          type="url"
          inputMode="url"
          aria-label={`LinkedIn profile of ${message.person}`}
          placeholder="Their LinkedIn page, if you have it"
          className={control}
          value={link}
          onChange={(event) => setLink(event.target.value)}
        />
        <a
          className={textLink}
          href={personUrl({ ...message, profileUrl: null }, company)}
          target="_blank"
          rel="noreferrer"
        >
          Find {message.person} on LinkedIn
        </a>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {(!isApproved || !isSame) && (
          <Button
            disabled={pending}
            onClick={() =>
              run(() => saveInvitation(companyId, text, link, true))
            }
          >
            {isApproved ? "Save" : "Approve"}
          </Button>
        )}
        {isApproved && isSame && (
          <p role="status" className="font-medium text-positive">
            Approved. It is in Reach out on your phone.
          </p>
        )}
        <button
          type="button"
          className={quietButton}
          disabled={pending}
          onClick={() => run(() => removeLinkedIn(companyId))}
        >
          Remove
        </button>
      </div>
      {problem && (
        <p role="alert" className="text-negative">
          {problem}
        </p>
      )}
    </div>
  );
}

/** LinkedIn on a company's card, from choosing the person to what came of it. */
export function CompanyLinkedIn({
  companyId,
  company,
  message,
  contacts,
  onChange,
}: {
  companyId: string;
  company: string;
  message: LinkedInMessage | null;
  contacts: Contact[];
  onChange: () => void;
}) {
  const [person, setPerson] = useState("");
  const { pending, problem, run } = useAction(onChange);
  const chosen = person || contacts[0]?.name;
  return (
    <section className="grid grid-cols-[minmax(0,1fr)] gap-2">
      <h3 className="font-semibold">LinkedIn</h3>
      {message ? (
        <>
          <p>
            <strong className="font-medium">{message.person}</strong>
            {message.title && `, ${message.title}`}
            <span className="block text-muted">
              Status: {LINKEDIN_STATUS[message.status]}
            </span>
          </p>
          {message.status === "draft" || message.status === "approved" ? (
            <InvitationEditor
              key={message.at}
              companyId={companyId}
              company={company}
              message={message}
              onChange={onChange}
            />
          ) : (
            <a
              className={textLink}
              href={personUrl(message, company)}
              target="_blank"
              rel="noreferrer"
            >
              Open {message.person} on LinkedIn
            </a>
          )}
        </>
      ) : contacts.length ? (
        <div className="flex flex-wrap gap-2">
          <select
            aria-label="Whom to write to"
            className={`${control} min-w-0 flex-[1_1_12rem]`}
            value={chosen}
            onChange={(event) => setPerson(event.target.value)}
          >
            {contacts.map(({ id, name, title }) => (
              <option key={id} value={name}>
                {title ? `${name}, ${title}` : name}
              </option>
            ))}
          </select>
          <button
            type="button"
            className={quietButton}
            disabled={pending}
            onClick={() => run(() => prepareLinkedIn(companyId, chosen))}
          >
            Write a message
          </button>
        </div>
      ) : (
        <p className="text-muted">
          Nobody is known here yet. Research the company, or add the person
          under Contacts.
        </p>
      )}
      {problem && (
        <p role="alert" className="text-negative">
          {problem}
        </p>
      )}
    </section>
  );
}
