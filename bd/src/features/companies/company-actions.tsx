"use client";

import { useState, useTransition } from "react";
import {
  addToToday,
  deleteList,
  removeFromList,
  saveToList,
} from "@/app/actions";
import { DAILY_TARGET, type SavedList } from "@/data/model";
import { listTitle } from "@/data/today";
import { Button, control, quietButton } from "@/components/ui";

/** Puts one company into today's list or any other, and shows where it already is. */
export function CompanyActions({
  companyId,
  lists,
  memberOf,
  todayName,
  onChange,
}: {
  companyId: string;
  lists: SavedList[];
  memberOf: string[];
  todayName: string;
  onChange: () => void;
}) {
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);
  const daily = lists.find((list) => list.isDaily && list.name === todayName);
  const inToday = !!daily && memberOf.includes(daily.id);
  const full = !inToday && (daily?.count ?? 0) >= DAILY_TARGET;
  const others = lists.filter(
    (list) => memberOf.includes(list.id) && list !== daily,
  );
  const run = (work: () => Promise<unknown>) =>
    start(async () => {
      setFailed(false);
      await work().catch(() => setFailed(true));
      onChange();
    });

  return (
    <div className="grid gap-3">
      {inToday ? (
        <button
          type="button"
          className={quietButton}
          disabled={pending}
          onClick={() => run(() => removeFromList(daily.id, companyId))}
        >
          In today’s {DAILY_TARGET}. Remove
        </button>
      ) : (
        <Button
          disabled={pending || full}
          onClick={() => run(() => addToToday([companyId]))}
        >
          {full
            ? `Today’s ${DAILY_TARGET} is full`
            : `Add to today’s ${DAILY_TARGET}`}
        </Button>
      )}
      <form
        className="flex gap-2"
        action={(data) =>
          run(() => saveToList(String(data.get("list")), [companyId]))
        }
      >
        <input
          name="list"
          required
          maxLength={80}
          list="saved-lists"
          autoComplete="off"
          aria-label="List name"
          placeholder="Or another list"
          className={`${control} min-w-0 flex-1`}
        />
        <datalist id="saved-lists">
          {lists
            .filter((list) => !list.isDaily)
            .map((list) => (
              <option key={list.id} value={list.name} />
            ))}
        </datalist>
        <button type="submit" className={quietButton} disabled={pending}>
          Save
        </button>
      </form>
      {others.length > 0 && (
        <p className="text-muted">Also in {others.map(listTitle).join("; ")}</p>
      )}
      {failed && (
        <p role="alert" className="text-negative">
          That was not saved. Try again.
        </p>
      )}
    </div>
  );
}

export function RemoveButton({
  listId,
  companyId,
  name,
}: {
  listId: string;
  companyId: string;
  name: string;
}) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      aria-label={`Remove ${name}`}
      disabled={pending}
      className="h-10 px-2 text-muted underline underline-offset-4 hover:text-ink"
      onClick={() => start(() => removeFromList(listId, companyId))}
    >
      Remove
    </button>
  );
}

export function DeleteListButton({
  listId,
  title,
}: {
  listId: string;
  title: string;
}) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      aria-label={`Delete the list ${title}`}
      disabled={pending}
      className="h-10 px-2 text-muted underline underline-offset-4 hover:text-negative"
      onClick={() => {
        if (
          window.confirm(
            `Delete the list “${title}”? The companies stay on the map.`,
          )
        )
          start(() => deleteList(listId));
      }}
    >
      Delete
    </button>
  );
}
