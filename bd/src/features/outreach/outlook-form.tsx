"use client";

import { useEffect, useState, useTransition } from "react";
import {
  checkReplies,
  connectOutlook,
  finishOutlook,
  importReplies,
  type Synced,
} from "@/app/actions";
import { Button, control, quietButton, textLink } from "@/components/ui";
import type { SignIn } from "./outlook";

const ASK_EVERY = 6000;

/** Connects Outlook through a code that the user types on Microsoft's page. */
export function ConnectOutlook({ clientId }: { clientId: string | null }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [waiting, setWaiting] = useState<(SignIn & { id: string }) | null>(
    null,
  );
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(async () => {
      const result = await finishOutlook(waiting.id, waiting.device).catch(
        () => ({ error: undefined, done: false }),
      );
      if (result.error) setError(result.error);
      if (result.error || result.done) setWaiting(null);
    }, ASK_EVERY);
    return () => clearInterval(timer);
  }, [waiting]);
  if (waiting)
    return (
      <p role="status">
        Open{" "}
        <a
          className={textLink}
          href={waiting.page}
          target="_blank"
          rel="noreferrer"
        >
          {waiting.page.replace("https://", "")}
        </a>
        , type{" "}
        <strong className="font-semibold tracking-wider">{waiting.code}</strong>{" "}
        and sign in. This page notices when you are done.
      </p>
    );
  return (
    <form
      className="grid max-w-md gap-2"
      action={(data) =>
        start(async () => {
          setError(null);
          const id = String(data.get("client")).trim();
          const result = await connectOutlook(id);
          if ("error" in result) setError(result.error);
          else setWaiting({ ...result, id });
        })
      }
    >
      <input
        name="client"
        required
        autoComplete="off"
        defaultValue={clientId ?? ""}
        aria-label="Application ID from Microsoft"
        placeholder="Application ID from Microsoft"
        className={control}
      />
      <p className="text-muted">
        {clientId
          ? "Somebody on your team did this already, so the ID is filled in. "
          : ""}
        Microsoft gives the ID once, when you register this app at{" "}
        <a
          className={textLink}
          href="https://entra.microsoft.com"
          target="_blank"
          rel="noreferrer"
        >
          entra.microsoft.com
        </a>
        . The steps are in the README. Use your own business’s mailbox, not an
        employer’s.
      </p>
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Asking Microsoft" : "Connect Outlook"}
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-negative">
          {error}
        </p>
      )}
    </form>
  );
}

/** Finds answers in the inbox, or in a file that Outlook exported. */
export function Replies({ outlook }: { outlook: boolean }) {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<Synced | null>(null);
  const run = (work: () => Promise<Synced>) =>
    start(async () =>
      setResult(
        await work().catch(() => ({ error: "That did not work. Try again." })),
      ),
    );
  return (
    <div className="grid gap-3">
      {outlook && (
        <div>
          <p className="mb-2">
            The app looks in your inbox every five minutes. It only acts on
            messages from companies you wrote to, and keeps only the subject.
          </p>
          <button
            type="button"
            className={quietButton}
            disabled={pending}
            onClick={() => run(checkReplies)}
          >
            Check now
          </button>
        </div>
      )}
      <label className="grid gap-1">
        <span>
          From a file: in Outlook choose File, Open &amp; Export, Import/Export,
          Export to a file, Comma Separated Values, Inbox.
        </span>
        <input
          type="file"
          accept=".csv,text/csv"
          disabled={pending}
          className="min-h-10 max-w-full"
          onChange={(event) => {
            const input = event.target;
            const chosen = input.files?.[0];
            if (!chosen) return;
            run(async () => {
              const answer = await importReplies(await chosen.text());
              input.value = "";
              return answer;
            });
          }}
        />
      </label>
      {result && (
        <p
          role={result.error ? "alert" : "status"}
          className={result.error ? "text-negative" : ""}
        >
          {result.error ??
            (result.replies || result.refusals
              ? `${result.replies} replied, ${result.refusals} asked us to stop. Their records are up to date.`
              : "No new answers from companies you wrote to.")}
        </p>
      )}
    </div>
  );
}
