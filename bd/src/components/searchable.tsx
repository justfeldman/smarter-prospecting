"use client";

import { type ReactNode, useDeferredValue, useState } from "react";
import { fits } from "@/lib/search";
import { control, Panel } from "./ui";

export type Row = {
  key: string;
  /** What the search looks in. */
  text: string;
  row: ReactNode;
};

/** Rows with a search box above them. */
export function Searchable({ label, rows }: { label: string; rows: Row[] }) {
  const [typed, setTyped] = useState("");
  const wanted = useDeferredValue(typed);
  const found = rows.filter(({ text }) => fits(text, wanted));
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1">
        <input
          type="search"
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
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
            {found.map(({ key, row }) => (
              <li key={key}>{row}</li>
            ))}
          </ul>
        </Panel>
      ) : (
        <p className="text-muted">
          Nothing matches. Try part of the name, or a town.
        </p>
      )}
    </>
  );
}
