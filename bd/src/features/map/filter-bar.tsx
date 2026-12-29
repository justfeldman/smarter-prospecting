"use client";

import { ChevronDown } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  type ContactKind,
  CONTACTS,
  type Filters,
  type FitKind,
  FITS,
  GOOD_FIT,
  NO_FILTERS,
} from "./filters";
import { REACH, REACH_KEYS, SEGMENT_KEYS, SEGMENTS } from "@/lib/segments";
import { COUNTRIES, type Country, COUNTRY_KEYS } from "@/lib/countries";
import type { Stage } from "@/data/model";
import { STAGE_KEYS, STAGES } from "@/features/pipeline/stages";
import { control, quietButton } from "@/components/ui";

export function FilterBar({
  country,
  onCountry,
  filters,
  onChange,
}: {
  country: Country;
  onCountry: (country: Country) => void;
  filters: Filters;
  onChange: (filters: Filters) => void;
}) {
  const bar = useRef<HTMLDivElement>(null);
  // Phones show the search alone until asked for more.
  const [open, setOpen] = useState(false);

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
      className="relative z-10 flex flex-wrap items-center gap-2 border-b border-line bg-surface py-2.5 pl-3 pr-16"
    >
      <select
        aria-label="Country"
        className={control}
        value={country}
        onChange={(event) => onCountry(event.target.value as Country)}
      >
        {COUNTRY_KEYS.map((key) => (
          <option key={key} value={key}>
            {COUNTRIES[key].label}
          </option>
        ))}
      </select>
      <input
        type="search"
        aria-label="Search businesses"
        placeholder="Search name, type or city"
        value={filters.search}
        onChange={(event) =>
          onChange({ ...filters, search: event.target.value })
        }
        className={`${control} min-w-0 flex-1 sm:w-64 sm:flex-none`}
      />
      <button
        type="button"
        aria-expanded={open}
        className={`${quietButton} sm:hidden`}
        onClick={() => setOpen(!open)}
      >
        {filters === NO_FILTERS ? "Filters" : "Filters on"}
      </button>
      <div
        className={`${open ? "flex" : "hidden"} w-full flex-wrap items-center gap-2 sm:contents`}
      >
        <Menu
          label="Type"
          options={SEGMENT_KEYS.filter((key) => key !== "other").map((key) => [
            key,
            SEGMENTS[key].label,
          ])}
          chosen={filters.segments}
          onChange={(segments) => onChange({ ...filters, segments })}
        />
        <Menu
          label={COUNTRIES[country].region}
          options={Object.entries(COUNTRIES[country].regions)}
          chosen={filters.provinces}
          onChange={(provinces) => onChange({ ...filters, provinces })}
        />
        <Menu
          label="Locations"
          options={REACH_KEYS.map((key) => [key, REACH[key].label])}
          chosen={filters.reach}
          onChange={(reach) => onChange({ ...filters, reach })}
        />
        <Menu
          label="Fit"
          options={Object.entries(FITS) as [FitKind, string][]}
          chosen={filters.fits}
          onChange={(fits) => onChange({ ...filters, fits })}
        />
        <Menu<Stage | "none">
          label="Status"
          options={[
            ["none", "Not reviewed"],
            ...STAGE_KEYS.map((key): [Stage, string] => [
              key,
              STAGES[key].label,
            ]),
          ]}
          chosen={filters.stages}
          onChange={(stages) => onChange({ ...filters, stages })}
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
          title="Online stores, med spas and agencies, without chains of 31 or more"
          onClick={() => onChange(GOOD_FIT)}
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
