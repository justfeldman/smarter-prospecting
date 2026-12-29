"use client";

import { useState, useTransition } from "react";
import { connectEmail, disconnectEmail, saveSender } from "@/app/actions";
import { Button, control, textLink } from "@/components/ui";
import type { Sender } from "@/data/model";
import { OWN_PASSWORD } from "@/lib/environment";

/** The address emails go out from. */
export function EmailAccount({ connected }: { connected: string | null }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  if (connected)
    return (
      <p className="flex flex-wrap items-center gap-x-3">
        <span>
          Connected: <strong className="font-semibold">{connected}</strong>
        </span>
        {OWN_PASSWORD && (
          <button
            type="button"
            disabled={pending}
            className="min-h-10 text-muted underline underline-offset-4 hover:text-ink"
            onClick={() => start(() => disconnectEmail())}
          >
            Disconnect
          </button>
        )}
      </p>
    );
  if (!OWN_PASSWORD)
    return (
      <p className="text-muted">
        Gmail is not available on this page. Connect it under Settings,
        Connectors on claude.ai, then reload.
      </p>
    );
  return (
    <form
      className="grid max-w-md gap-2"
      action={(data) =>
        start(async () => {
          setError((await connectEmail(data)).error ?? null);
        })
      }
    >
      <input
        name="address"
        type="email"
        required
        aria-label="Gmail address"
        placeholder="Gmail address"
        className={control}
      />
      <input
        name="password"
        type="password"
        required
        autoComplete="off"
        aria-label="App password"
        placeholder="App password, 16 letters"
        className={control}
      />
      <p className="text-muted">
        Google makes an app password for you at{" "}
        <a
          className={textLink}
          href="https://myaccount.google.com/apppasswords"
          target="_blank"
          rel="noreferrer"
        >
          myaccount.google.com/apppasswords
        </a>
        . It opens your whole mailbox, so it stays in a file on this computer.
        You can cancel it there at any time.
      </p>
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Checking" : "Connect Gmail"}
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

const FIELDS = [
  ["name", "Your name", "text"],
  ["email", "Your email address", "email"],
  ["business", "Your business", "text"],
  ["address", "Your business mailing address", "text"],
] as const;

/** Every marketing email has to say who sends it and where they are. */
export function SenderForm({ sender }: { sender: Sender | null }) {
  const [pending, start] = useTransition();
  const [state, setState] = useState<"saved" | "failed" | null>(null);
  return (
    <form
      className="grid gap-3 sm:grid-cols-2"
      action={(data) =>
        start(async () => {
          setState(null);
          await saveSender(data).then(
            () => setState("saved"),
            () => setState("failed"),
          );
        })
      }
    >
      {FIELDS.map(([name, label, type]) => (
        <label key={name} className="grid gap-1">
          {label}
          <input
            key={sender?.[name]}
            name={name}
            type={type}
            required
            maxLength={200}
            defaultValue={sender?.[name] ?? ""}
            className={control}
          />
        </label>
      ))}
      <div className="flex items-center gap-3 sm:col-span-2">
        <Button type="submit" disabled={pending}>
          Save
        </Button>
        {state === "saved" && <span role="status">Saved.</span>}
        {state === "failed" && (
          <span role="alert" className="text-negative">
            That was not saved. All four are needed.
          </span>
        )}
      </div>
    </form>
  );
}
