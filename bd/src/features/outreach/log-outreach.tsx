"use client";

import { useState, useTransition } from "react";
import { logOutreach } from "@/app/actions";
import { Button, control, quietButton } from "@/components/ui";
import type { OutreachItem, OutreachKind, Pipeline } from "@/data/model";
import { MAX_TRIES, nextFollowUp, OUTREACH, OUTREACH_KEYS } from "./plan";

/** Writes down what passed between a company and us, with a date to come back to them. */
export function LogOutreach({
  companyId,
  pipeline,
  items,
  todayName,
  onChange,
}: {
  companyId: string;
  pipeline: Pipeline | null;
  items: OutreachItem[];
  todayName: string;
  onChange: () => void;
}) {
  const [open, setOpen] = useState<OutreachKind | null>(null);
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);
  const tries = pipeline?.tries ?? 0;
  return (
    <section className="grid gap-2">
      <h3 className="font-semibold">Outreach</h3>
      <div
        role="group"
        aria-label="Log outreach"
        className="flex flex-wrap gap-2"
      >
        {OUTREACH_KEYS.map((kind) => (
          <button
            key={kind}
            type="button"
            aria-pressed={open === kind}
            className={`${quietButton} ${open === kind ? "border-accent! text-accent-strong" : ""}`}
            onClick={() => setOpen(open === kind ? null : kind)}
          >
            {OUTREACH[kind].button}
          </button>
        ))}
      </div>
      {open && (
        <form
          key={open}
          className="grid gap-2 rounded-md bg-subtle p-3"
          action={(data) =>
            start(async () => {
              setFailed(false);
              try {
                await logOutreach(
                  companyId,
                  open,
                  String(data.get("text") ?? ""),
                  String(data.get("followUp") ?? "") || null,
                );
                setOpen(null);
                onChange();
              } catch {
                setFailed(true);
              }
            })
          }
        >
          <input
            name="text"
            maxLength={500}
            aria-label="Note"
            placeholder="Note, such as who you spoke to"
            autoComplete="off"
            className={control}
          />
          <label className="flex flex-wrap items-center gap-2">
            {open === "meeting" ? "Meeting on" : "Follow up on"}
            <input
              name="followUp"
              type="date"
              className={control}
              defaultValue={nextFollowUp(open, tries, todayName) ?? ""}
            />
          </label>
          <div>
            <Button type="submit" disabled={pending}>
              Save
            </Button>
          </div>
        </form>
      )}
      {failed && (
        <p role="alert" className="text-negative">
          That was not saved. Try again.
        </p>
      )}
      {tries > 0 && (
        <p className="text-muted">
          {tries} {tries === 1 ? "try" : "tries"} without an answer.
          {tries >= MAX_TRIES && " Time to leave them alone for a while."}
        </p>
      )}
      {items.length > 0 && (
        <ul className="grid gap-1">
          {items.map(({ at, kind, text }) => (
            <li key={at + kind} className="grid grid-cols-[6rem_1fr] gap-3">
              <time dateTime={at} className="tabular-nums text-muted">
                {at.slice(0, 10)}
              </time>
              <span className="min-w-0 break-words">
                {OUTREACH[kind].done}
                {text && <span className="text-muted">: {text}</span>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
