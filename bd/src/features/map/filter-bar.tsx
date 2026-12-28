"use client";

import { ChevronDown } from "lucide-react";
import { useEffect, useRef } from "react";
import {
  type ContactKind,
  CONTACTS,
  type Filters,
  GOOD_FIT,
  NO_FILTERS,
} from "./filters";
import { INDUSTRIES, INDUSTRY_KEYS, SIZE_KEYS, SIZES } from "@/lib/industries";
import { control, quietButton } from "@/components/ui";

export function FilterBar({
  filters,
  areas,
  onChange,
}: {
  filters: Filters;
  areas: string[];
  onChange: (filters: Filters) => void;
}) {
  const bar = useRef<HTMLDivElement>(null);

  // Menus close on a click elsewhere or on Escape, as people expect.
  useEffect(() => {
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent && event.key !== "Escape") return;
      for (const menu of bar.current?.querySelectorAll("details[open]") ?? []) {
        if (
          event instanceof KeyboardEvent ||
          !menu.contains(event.target as Node)
        )
          menu.removeAttribute("open");
      }
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, []);

  return (
    <div
      ref={bar}
      className="relative z-10 flex flex-wrap items-center gap-2 border-b border-line bg-surface px-3 py-2.5"
    >
      <input
        type="search"
        aria-label="Search businesses"
        placeholder="Search name, activity or street"
        value={filters.search}
        onChange={(event) =>
          onChange({ ...filters, search: event.target.value })
        }
        className={`${control} w-full sm:w-64`}
      />
      <Menu
        label="Industry"
        options={INDUSTRY_KEYS.map((key) => [key, INDUSTRIES[key].label])}
        chosen={filters.industries}
        onChange={(industries) => onChange({ ...filters, industries })}
      />
      <Menu
        label="Staff"
        options={SIZE_KEYS.map((key) => [key, SIZES[key].label])}
        chosen={filters.sizes}
        onChange={(sizes) => onChange({ ...filters, sizes })}
      />
      <Menu
        label="Area"
        options={areas.map((area) => [area, area])}
        chosen={filters.areas}
        onChange={(chosen) => onChange({ ...filters, areas: chosen })}
      />
      <Menu
        label="Contact"
        options={Object.entries(CONTACTS) as [ContactKind, string][]}
        chosen={filters.contacts}
        onChange={(contacts) => onChange({ ...filters, contacts })}
      />
      <label className="flex h-10 items-center gap-2 px-1">
        <input
          type="checkbox"
          className="size-4 accent-accent"
          checked={filters.hideSaved}
          onChange={(event) =>
            onChange({ ...filters, hideSaved: event.target.checked })
          }
        />
        Hide saved
      </label>
      <button
        type="button"
        className={quietButton}
        title="Wholesale, transport and construction, 10 to 99 staff, with a phone number"
        onClick={() => onChange({ ...GOOD_FIT, hideSaved: true })}
      >
        Suggested start
      </button>
      {filters !== NO_FILTERS && (
        <button
          type="button"
          className="h-10 px-2 text-muted underline underline-offset-4 hover:text-ink"
          onClick={() => onChange(NO_FILTERS)}
        >
          Clear
        </button>
      )}
    </div>
  );
}

function Menu<T extends string>({
  label,
  options,
  chosen,
  onChange,
}: {
  label: string;
  options: [T, string][];
  chosen: ReadonlySet<T>;
  onChange: (chosen: ReadonlySet<T>) => void;
}) {
  const toggle = (value: T) => {
    const next = new Set(chosen);
    if (!next.delete(value)) next.add(value);
    onChange(next);
  };
  return (
    <details name="filters" className="sm:relative">
      <summary
        className={`${quietButton} cursor-pointer list-none [&::-webkit-details-marker]:hidden ${
          chosen.size ? "border-accent! text-accent-strong" : ""
        }`}
      >
        {label}
        {chosen.size > 0 && (
          <span className="tabular-nums">({chosen.size})</span>
        )}
        <ChevronDown aria-hidden className="size-4" />
      </summary>
      <fieldset className="absolute left-3 right-3 z-20 mt-1 max-h-80 overflow-y-auto rounded-md border border-line bg-surface p-2 sm:left-0 sm:right-auto sm:w-64">
        <legend className="sr-only">{label}</legend>
        {options.map(([value, text]) => (
          <label
            key={value}
            className="flex min-h-9 items-center gap-2.5 rounded px-2 hover:bg-subtle"
          >
            <input
              type="checkbox"
              className="size-4 accent-accent"
              checked={chosen.has(value)}
              onChange={() => toggle(value)}
            />
            {text}
          </label>
        ))}
      </fieldset>
    </details>
  );
}
