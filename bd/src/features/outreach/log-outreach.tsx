"use client";

import { useState, useTransition } from "react";
import {
  changeOutreach,
  logOutreach,
  removeOutreach,
  saveStage,
} from "@/app/actions";
import { Button, control, quietButton } from "@/components/ui";
import type { OutreachItem, OutreachKind, Pipeline, Stage } from "@/data/model";
import { LOGGED } from "@/features/notices/bell";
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
  const [editing, setEditing] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);
  const tries = pipeline?.tries ?? 0;
  const run = (work: () => Promise<unknown>) =>
    start(async () => {
      setFailed(false);
      try {
        await work();
        setOpen(null);
        setEditing(null);
        window.dispatchEvent(new Event(LOGGED));
      } catch {
        setFailed(true);
      }
      onChange();
    });
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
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
          className="grid grid-cols-[minmax(0,1fr)] gap-2 rounded-md bg-subtle p-3"
          action={(data) =>
            run(async () => {
              const mood = String(data.get("mood") ?? "");
              await logOutreach(
                companyId,
                open,
                String(data.get("text") ?? ""),
                String(data.get("followUp") ?? "") || null,
              );
              if (mood) await saveStage(companyId, mood as Stage);
            })
          }
        >
          <input
            name="text"
            maxLength={500}
            aria-label="Note"
            placeholder="Note, such as what they said"
            autoComplete="off"
            className={control}
          />
          {(open === "talk" || open === "reply") && (
            <label className="flex flex-wrap items-center gap-2">
              Are they interested?
              <select name="mood" className={control}>
                <option value="">Not sure yet</option>
                <option value="replied">Yes</option>
                <option value="notFit">No</option>
              </select>
            </label>
          )}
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
      {items.length > 0 ? (
        <ul className="divide-y divide-line border-y border-line">
          {items.map(({ id, at, kind, text }) => (
            <li key={id} className="py-2">
              <div className="flex items-start gap-3">
                <time
                  dateTime={at}
                  className="w-20 shrink-0 tabular-nums text-muted"
                >
                  {at.slice(0, 10)}
                </time>
                <span className="min-w-0 flex-1 break-words">
                  {OUTREACH[kind].done}
                  {text && <span className="text-muted">: {text}</span>}
                </span>
                <button
                  type="button"
                  aria-expanded={editing === id}
                  aria-label={`Correct: ${OUTREACH[kind].done}, ${at.slice(0, 10)}`}
                  className="min-h-6 shrink-0 text-muted underline underline-offset-4 hover:text-ink"
                  onClick={() => setEditing(editing === id ? null : id)}
                >
                  Correct
                </button>
              </div>
              {editing === id && (
                <form
                  className="mt-2 grid grid-cols-[minmax(0,1fr)] gap-2 rounded-md bg-subtle p-3"
                  action={(data) =>
                    run(() =>
                      changeOutreach(
                        companyId,
                        id,
                        String(data.get("text") ?? ""),
                      ),
                    )
                  }
                >
                  <input
                    name="text"
                    maxLength={500}
                    aria-label="Note"
                    defaultValue={text}
                    autoComplete="off"
                    className={control}
                  />
                  <div className="flex flex-wrap gap-2">
                    <Button type="submit" disabled={pending}>
                      Save note
                    </Button>
                    <button
                      type="button"
                      className={quietButton}
                      disabled={pending}
                      onClick={() => run(() => removeOutreach(companyId, id))}
                    >
                      It did not happen, remove it
                    </button>
                  </div>
                </form>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted">Nobody has contacted them yet.</p>
      )}
    </div>
  );
}
