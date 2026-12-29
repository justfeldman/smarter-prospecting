"use client";

import { useState, useTransition } from "react";
import { leaveAccount, makeLink, removePerson } from "@/app/account-actions";
import { Button, control } from "@/components/ui";

const quiet =
  "min-h-10 text-muted underline underline-offset-4 hover:text-ink disabled:no-underline";

/** Shows a new link once. The person who asked for it passes it on. */
function Link({ link }: { link: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="mt-2 grid gap-1">
      <p>
        Send this link to them yourself. It works once, for seven days, and is
        not shown again.
      </p>
      <div className="flex flex-wrap gap-2">
        <input
          readOnly
          aria-label="Link"
          value={link}
          className={`${control} min-w-0 flex-1`}
          onFocus={(event) => event.target.select()}
        />
        <Button
          onClick={() =>
            navigator.clipboard.writeText(link).then(
              () => setCopied(true),
              () => setCopied(false),
            )
          }
        >
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
    </div>
  );
}

export function Invite() {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<Awaited<
    ReturnType<typeof makeLink>
  > | null>(null);
  return (
    <>
      <form
        className="flex flex-wrap gap-2"
        action={(data) =>
          start(async () =>
            setResult(await makeLink({ name: String(data.get("name")) })),
          )
        }
      >
        <input
          name="name"
          required
          maxLength={100}
          aria-label="Their name"
          placeholder="Their name"
          className={control}
        />
        <Button type="submit" disabled={pending}>
          Make an invitation link
        </Button>
      </form>
      {result?.link && <Link key={result.link} link={result.link} />}
      {result?.error && (
        <p role="alert" className="mt-2 text-negative">
          {result.error}
        </p>
      )}
    </>
  );
}

/** For the owner: a way back in for somebody, or the end of their access. */
export function PersonActions({
  userId,
  name,
}: {
  userId: string;
  name: string;
}) {
  const [pending, start] = useTransition();
  const [link, setLink] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  return (
    <>
      <p className="flex flex-wrap items-center gap-x-4">
        {asking ? (
          <>
            <span>
              {name} loses access at once. Their work stays on record.
            </span>
            <button
              type="button"
              className="min-h-10 font-medium text-negative underline underline-offset-4"
              disabled={pending}
              onClick={() =>
                start(async () =>
                  setError((await removePerson(userId)).error ?? null),
                )
              }
            >
              Remove {name}
            </button>
            <button
              type="button"
              className={quiet}
              onClick={() => setAsking(false)}
            >
              Keep
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              className={quiet}
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const result = await makeLink({ userId });
                  setLink(result.link ?? null);
                  setError(result.error ?? null);
                })
              }
            >
              New password link
            </button>
            <button
              type="button"
              className={quiet}
              onClick={() => setAsking(true)}
            >
              Remove
            </button>
          </>
        )}
      </p>
      {link && <Link link={link} />}
      {error && (
        <p role="alert" className="text-negative">
          {error}
        </p>
      )}
    </>
  );
}

export function SignOut() {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      className={quiet}
      disabled={pending}
      onClick={() => start(() => leaveAccount())}
    >
      Sign out
    </button>
  );
}
