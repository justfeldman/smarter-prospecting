"use client";

import { type ReactNode, useDeferredValue, useState } from "react";
import { fits } from "@/lib/search";
import { control, Panel, quietButton } from "./ui";

export type Row = {
  key: string;
  /** What the search looks in. */
  text: string;
  row: ReactNode;
};

/** More come with a button, so that a long list stays quick on a phone. */
const SHOWN = 50;

/** Rows with a search box above them. */
export function Searchable({ label, rows }: { label: string; rows: Row[] }) {
  const [typed, setTyped] = useState("");
  const [shown, setShown] = useState(SHOWN);
  const wanted = useDeferredValue(typed);
  const found = rows.filter(({ text }) => fits(text, wanted));
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1">
        <input
          type="search"
          value={typed}
          onChange={(event) => {
            setTyped(event.target.value);
            setShown(SHOWN);
          }}
          aria-label={label}
          placeholder={label}
          autoComplete="off"
          className={`${control} w-full sm:w-80`}
        />
        <p role="status" className="tabular-nums text-muted">
          {wanted.trim() && `${found.length} of ${rows.length}`}
        </p>
      </div>
      {found.length ? (
        <Panel>
          <ul className="divide-y divide-line">
            {found.slice(0, shown).map(({ key, row }) => (
              <li key={key}>{row}</li>
            ))}
          </ul>
          {found.length > shown && (
            <div className="border-t border-line p-3">
              <button
                type="button"
                className={`${quietButton} w-full`}
                onClick={() => setShown(shown + SHOWN)}
              >
                Show {Math.min(SHOWN, found.length - shown)} more of{" "}
                {(found.length - shown).toLocaleString("en-CA")}
              </button>
            </div>
          )}
        </Panel>
      ) : (
        <p className="text-muted">
          Nothing matches. Try part of the name, or a town.
        </p>
      )}
    </>
  );
}
