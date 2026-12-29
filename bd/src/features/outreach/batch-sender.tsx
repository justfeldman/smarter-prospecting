"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { buildCampaign, sendCompanyEmail } from "@/app/actions";
import { Button, control, quietButton } from "@/components/ui";
import type { BatchItem } from "./campaign";
import { nextFollowUp } from "./plan";

const SIZES = [10, 25, 50];
/** Between two emails, as somebody would send them. */
const pause = () => 20_000 + Math.random() * 20_000;

export function BuildCampaign() {
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);
  return (
    <>
      <Button
        disabled={pending}
        onClick={() =>
          start(async () => {
            setFailed(false);
            await buildCampaign().catch(() => setFailed(true));
          })
        }
      >
        {pending ? "Choosing" : "Choose the first 1,000"}
      </Button>
      {failed && (
        <p role="alert" className="mt-2 text-negative">
          That did not work. Try again.
        </p>
      )}
    </>
  );
}

/** Shows today's emails, and sends them one by one after one approval. */
export function BatchSender({
  items,
  room,
  todayName,
}: {
  items: BatchItem[];
  /** How many more may go out today. */
  room: number;
  todayName: string;
}) {
  const [size, setSize] = useState(SIZES[0]);
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(new Set());
  const [checked, setChecked] = useState(false);
  /** The batch as it was approved. New data must not change it halfway. */
  const [run, setRun] = useState<BatchItem[] | null>(null);
  const [sent, setSent] = useState(0);
  const [left, setLeft] = useState<string[]>([]);
  const [ended, setEnded] = useState<string | null>(null);
  const stop = useRef(false);
  useEffect(
    () => () => {
      stop.current = true;
    },
    [],
  );

  const batch = items.slice(0, Math.min(size, room));
  const chosen = batch.filter(({ companyId }) => !skipped.has(companyId));

  const send = async () => {
    stop.current = false;
    setRun(chosen);
    setSent(0);
    setLeft([]);
    setEnded(null);
    for (const [index, item] of chosen.entries()) {
      if (index) {
        const until = Date.now() + pause();
        while (!stop.current && Date.now() < until)
          await new Promise((resolve) => setTimeout(resolve, 500));
      }
      if (stop.current) return setEnded("Stopped. The rest were not sent.");
      let error: string | undefined;
      let isOnlyThis: boolean | undefined;
      try {
        ({ error, isOnlyThis } = await sendCompanyEmail(
          item.companyId,
          item.email,
          item.draft,
          item.reason ?? "role",
          nextFollowUp("email", item.tries, todayName),
        ));
      } catch {
        error =
          "The app did not answer. Look in your Sent folder before you go on.";
      }
      if (error && !isOnlyThis)
        return setEnded(`Stopped at ${item.company}. ${error}`);
      if (error) setLeft((left) => [...left, `${item.company}: ${error}`]);
      else setSent((sent) => sent + 1);
    }
    setEnded("Finished.");
  };

  if (run)
    return (
      <div className="grid gap-3">
        <p role="status" className="font-semibold tabular-nums">
          {sent} of {run.length} sent
        </p>
        <progress
          className="h-2 w-full accent-accent"
          value={sent + left.length}
          max={run.length}
        />
        {left.length > 0 && (
          <ul className="text-notice">
            {left.map((text) => (
              <li key={text}>Not sent. {text}</li>
            ))}
          </ul>
        )}
        {ended ? (
          <>
            <p>{ended}</p>
            <div>
              <button
                type="button"
                className={quietButton}
                onClick={() => {
                  setRun(null);
                  setChecked(false);
                }}
              >
                Back to the list
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="text-muted">
              One goes out about every 30 seconds. Keep this page open.
            </p>
            <div>
              <button
                type="button"
                className={quietButton}
                onClick={() => (stop.current = true)}
              >
                Stop
              </button>
            </div>
          </>
        )}
      </div>
    );
  if (!batch.length)
    return (
      <p className="text-muted">
        {room > 0
          ? "Nothing to send today. Follow-ups appear here on their date."
          : "Today’s limit is reached. The next ones go out tomorrow."}
      </p>
    );
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <label className="flex flex-wrap items-center gap-2">
        How many today
        <select
          className={control}
          value={size}
          onChange={(event) => {
            setSize(Number(event.target.value));
            setChecked(false);
          }}
        >
          {SIZES.map((value) => (
            <option key={value}>{value}</option>
          ))}
        </select>
        <span className="text-muted">
          Start with 10 a day and go up over a few weeks.
        </span>
      </label>
      <ul className="divide-y divide-line border-y border-line">
        {batch.map((item) => (
          <li key={item.companyId} className="flex gap-3 py-2">
            <input
              type="checkbox"
              className="mt-1 size-5 shrink-0 accent-accent"
              aria-label={`Send to ${item.company}`}
              checked={!skipped.has(item.companyId)}
              onChange={() => {
                const next = new Set(skipped);
                if (!next.delete(item.companyId)) next.add(item.companyId);
                setSkipped(next);
              }}
            />
            <details className="min-w-0 flex-1">
              <summary className="cursor-pointer">
                <strong className="font-semibold">{item.company}</strong>{" "}
                <span className="break-words text-muted">
                  {[item.person, item.email, item.city, item.country]
                    .filter(Boolean)
                    .join(", ")}
                  . {item.label ?? `Template ${item.tries + 1}`}
                </span>
              </summary>
              <p className="mt-2 font-medium">{item.draft.subject}</p>
              <p className="mt-1 whitespace-pre-line break-words">
                {item.draft.body}
              </p>
            </details>
          </li>
        ))}
      </ul>
      <label className="flex gap-3">
        <input
          type="checkbox"
          className="mt-1 size-5 shrink-0 accent-accent"
          checked={checked}
          onChange={() => setChecked(!checked)}
        />
        <span>
          I read these. Each address is a published business address, and the
          email is about that business’s work.
        </span>
      </label>
      <div>
        <Button disabled={!checked || !chosen.length} onClick={send}>
          Send {chosen.length} {chosen.length === 1 ? "email" : "emails"}
        </Button>
      </div>
    </div>
  );
}
