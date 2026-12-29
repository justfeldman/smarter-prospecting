"use client";

import { useState, useTransition } from "react";
import {
  connectKey,
  copyNow,
  disconnectKey,
  lookForMeetings,
} from "@/app/connection-actions";
import { Button, control, quietButton } from "@/components/ui";

/** Connects a service with a key, or lets go of it. */
export function KeyForm({
  service,
  label,
  account,
}: {
  service: string;
  label: string;
  account: string | null;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  if (account)
    return (
      <p className="flex flex-wrap items-center gap-x-4">
        <span className="min-w-0 break-words">
          Connected: <strong className="font-semibold">{account}</strong>
        </span>
        <button
          type="button"
          disabled={pending}
          className="min-h-10 text-muted underline underline-offset-4 hover:text-ink"
          onClick={() => start(() => disconnectKey(service))}
        >
          Disconnect
        </button>
      </p>
    );
  return (
    <form
      className="flex max-w-md flex-wrap gap-2"
      action={(data) =>
        start(async () =>
          setError((await connectKey(service, data)).error ?? null),
        )
      }
    >
      <input
        name="key"
        type="password"
        required
        autoComplete="off"
        aria-label={`${label} key`}
        placeholder={`${label} key`}
        className={`${control} min-w-0 flex-1`}
      />
      <Button type="submit" disabled={pending}>
        {pending ? "Checking" : "Connect"}
      </Button>
      {error && (
        <p role="alert" className="w-full text-negative">
          {error}
        </p>
      )}
    </form>
  );
}

/** A button that does one thing and says how it went. */
function Once({
  label,
  work,
}: {
  label: string;
  work: () => Promise<{ said?: string; error?: string }>;
}) {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<{
    said?: string;
    error?: string;
  } | null>(null);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        className={quietButton}
        disabled={pending}
        onClick={() =>
          start(async () =>
            setResult(
              await work().catch(() => ({
                error: "That did not work. Try again.",
              })),
            ),
          )
        }
      >
        {pending ? "One moment" : label}
      </button>
      {result && (
        <p
          role={result.error ? "alert" : "status"}
          className={result.error ? "text-negative" : ""}
        >
          {result.error ?? result.said}
        </p>
      )}
    </div>
  );
}

export const MeetingsNow = () => (
  <Once
    label="Look for meetings now"
    work={async () => {
      const { found, error } = await lookForMeetings();
      return { error, said: `${found} new.` };
    }}
  />
);

export const CopyNow = () => (
  <Once
    label="Update the file now"
    work={async () => ({ ...(await copyNow()), said: "Done." })}
  />
);
