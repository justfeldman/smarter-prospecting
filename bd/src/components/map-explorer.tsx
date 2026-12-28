"use client";

import { ArrowLeft } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  useDeferredValue,
  useEffect,
  useMemo,
  useState,
  useTransition,
} from "react";
import { addToToday } from "@/app/actions";
import type { CompaniesResponse } from "@/app/api/companies/route";
import {
  type Company,
  filterCompanies,
  type Filters,
  NO_FILTERS,
  type Sort,
  sortCompanies,
} from "@/lib/company";
import { INDUSTRIES, SIZES } from "@/lib/industries";
import type { SavedList } from "@/lib/store";
import type { Bounds } from "./business-map";
import { CompanyActions } from "./company-actions";
import { CompanyDetails } from "./company-details";
import { FilterBar } from "./filter-bar";
import { Button, control, quietButton } from "./ui";

const BusinessMap = dynamic(() => import("./business-map"), { ssr: false });
const ROWS = 100;

// Kept while the app is open, so a visit to Outbound does not lose your place.
const memory: { data?: CompaniesResponse; filters: Filters } = {
  filters: NO_FILTERS,
};

export function MapExplorer({
  lists,
  memberships,
  todayName,
  target,
}: {
  lists: SavedList[];
  memberships: Record<string, number[]>;
  todayName: string;
  target: number;
}) {
  const [data, setData] = useState(memory.data);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [filters, setFilters] = useState(memory.filters);
  const [sort, setSort] = useState<Sort>("contact");
  const [inView, setInView] = useState(false);
  const [bounds, setBounds] = useState<Bounds | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [place, setPlace] = useState<string[] | null>(null);
  const [rows, setRows] = useState(ROWS);
  const [phoneView, setPhoneView] = useState<"map" | "list">("map");

  useEffect(() => {
    if (memory.data) return;
    let current = true;
    fetch("/api/companies")
      .then((response) => {
        if (!response.ok) throw new Error(String(response.status));
        return response.json() as Promise<CompaniesResponse>;
      })
      .then((result) => {
        memory.data = result;
        if (current) setData(result);
      })
      .catch(() => current && setFailed(true));
    return () => {
      current = false;
    };
  }, [attempt]);

  const companies = useMemo(() => data?.companies ?? [], [data]);
  const byId = useMemo(
    () => new Map(companies.map((c) => [c.id, c])),
    [companies],
  );
  const areas = useMemo(
    () => [...new Set(companies.flatMap((c) => c.area ?? []))].sort(),
    [companies],
  );
  const saved = useMemo(() => new Set(Object.keys(memberships)), [memberships]);
  const settled = useDeferredValue(filters);
  const matching = useMemo(
    () => filterCompanies(companies, settled, saved),
    [companies, settled, saved],
  );
  const listed = useMemo(() => {
    const visible = place
      ? place.flatMap((id) => byId.get(id) ?? [])
      : inView && bounds
        ? matching.filter(
            ({ lng, lat }) =>
              lng >= bounds.west &&
              lng <= bounds.east &&
              lat >= bounds.south &&
              lat <= bounds.north,
          )
        : matching;
    return sortCompanies(visible, sort);
  }, [matching, place, byId, inView, bounds, sort]);

  const daily = lists.find((list) => list.isDaily && list.name === todayName);
  const selected = selectedId ? (byId.get(selectedId) ?? null) : null;

  const changeFilters = (next: Filters) => {
    memory.filters = next;
    setFilters(next);
    setPlace(null);
    setSelectedId(null);
    setRows(ROWS);
  };
  const pick = (ids: string[]) => {
    setPlace(ids.length > 1 ? ids : null);
    setSelectedId(ids.length === 1 ? ids[0] : null);
    setPhoneView("list");
  };

  return (
    <div className="flex h-full flex-col">
      <h1 className="sr-only">Prospecting map</h1>
      <FilterBar filters={filters} areas={areas} onChange={changeFilters} />
      <div
        className="grid grid-cols-2 border-b border-line bg-surface lg:hidden"
        role="group"
        aria-label="View"
      >
        {(["map", "list"] as const).map((view) => (
          <button
            key={view}
            type="button"
            aria-pressed={phoneView === view}
            onClick={() => setPhoneView(view)}
            className={`h-10 border-b-2 font-medium ${
              phoneView === view
                ? "border-accent text-accent-strong"
                : "border-transparent text-muted"
            }`}
          >
            {view === "map" ? "Map" : "List"}
          </button>
        ))}
      </div>
      <div className="relative min-h-0 flex-1 lg:flex">
        <div className="absolute inset-0 isolate lg:relative lg:flex-1">
          <BusinessMap
            companies={matching}
            saved={saved}
            selected={selected}
            onPick={pick}
            onMove={setBounds}
          />
          {!data && (
            <div
              role="status"
              className="absolute inset-x-4 top-4 mx-auto max-w-sm rounded-md border border-line bg-surface px-4 py-3"
            >
              {failed ? (
                <>
                  <p>The business directory could not be loaded.</p>
                  <button
                    type="button"
                    className={`${quietButton} mt-2`}
                    onClick={() => {
                      setFailed(false);
                      setAttempt(attempt + 1);
                    }}
                  >
                    Try again
                  </button>
                </>
              ) : (
                "Loading businesses. The first time takes a few seconds."
              )}
            </div>
          )}
        </div>
        <aside
          aria-label="Companies"
          className={`absolute inset-0 flex flex-col bg-surface lg:static lg:w-96 lg:border-l lg:border-line ${
            phoneView === "map" ? "max-lg:hidden" : ""
          }`}
        >
          <p className="flex items-center justify-between border-b border-line bg-subtle px-4 py-2">
            <span>
              Today’s {target}:{" "}
              <strong className="font-semibold tabular-nums">
                {daily?.count ?? 0} picked
              </strong>
            </span>
            <Link
              href="/outbound"
              className="text-accent-strong underline underline-offset-4"
            >
              Open in Outbound
            </Link>
          </p>
          {selected ? (
            <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-6">
              <button
                type="button"
                className="flex h-11 items-center gap-1.5 text-muted hover:text-ink"
                onClick={() => setSelectedId(null)}
              >
                <ArrowLeft aria-hidden className="size-4" /> Back to list
              </button>
              <h2 className="mb-4 text-lg font-semibold">
                <Link
                  href={`/companies/${selected.id}`}
                  className="hover:underline"
                >
                  {selected.name}
                </Link>
              </h2>
              <div className="mb-5">
                <CompanyActions
                  key={selected.id}
                  companyId={selected.id}
                  lists={lists}
                  memberOf={memberships[selected.id] ?? []}
                  todayName={todayName}
                  target={target}
                />
              </div>
              <CompanyDetails company={selected} />
            </div>
          ) : (
            <>
              <div className="grid gap-2 border-b border-line px-4 py-3">
                <div className="flex items-center justify-between gap-2">
                  <p aria-live="polite">
                    <strong className="font-semibold tabular-nums">
                      {listed.length.toLocaleString("en-CA")}
                    </strong>{" "}
                    {place
                      ? "at this spot"
                      : listed.length === 1
                        ? "business"
                        : "businesses"}
                  </p>
                  {place ? (
                    <button
                      type="button"
                      className={quietButton}
                      onClick={() => setPlace(null)}
                    >
                      Show all
                    </button>
                  ) : (
                    <select
                      aria-label="Sort"
                      className={control}
                      value={sort}
                      onChange={(event) => setSort(event.target.value as Sort)}
                    >
                      <option value="contact">Most contact details</option>
                      <option value="name">Name</option>
                    </select>
                  )}
                </div>
                {!place && (
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      className="size-4 accent-accent"
                      checked={inView}
                      onChange={(event) => setInView(event.target.checked)}
                    />
                    Only what the map shows
                  </label>
                )}
                <FillToday
                  room={target - (daily?.count ?? 0)}
                  candidates={listed.filter(
                    (company) => !saved.has(company.id),
                  )}
                />
              </div>
              <ul className="min-h-0 flex-1 divide-y divide-line overflow-y-auto">
                {listed.slice(0, rows).map((company) => (
                  <li key={company.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(company.id)}
                      className="w-full px-4 py-2.5 text-left -outline-offset-2 hover:bg-subtle"
                    >
                      <span className="flex justify-between gap-3 font-medium">
                        {company.name}
                        {saved.has(company.id) && (
                          <span className="shrink-0 text-xs text-notice">
                            Saved
                          </span>
                        )}
                      </span>
                      <span className="block text-muted">
                        {summary(company)}
                      </span>
                    </button>
                  </li>
                ))}
                {listed.length > rows && (
                  <li className="p-3">
                    <button
                      type="button"
                      className={`${quietButton} w-full`}
                      onClick={() => setRows(rows + ROWS)}
                    >
                      Show more
                    </button>
                  </li>
                )}
                {data && !listed.length && (
                  <li className="px-4 py-6 text-muted">
                    No businesses match. Clear a filter to see more.
                  </li>
                )}
              </ul>
            </>
          )}
          {data && (
            <p className="border-t border-line px-4 py-2 text-xs text-muted">
              City of Mississauga Business Directory 2025, read{" "}
              {data.readAt.slice(0, 10)}. Not every business is listed.
            </p>
          )}
        </aside>
      </div>
    </div>
  );
}

function summary(company: Company): string {
  return [
    INDUSTRIES[company.industry].label,
    company.size !== "unknown" && `${SIZES[company.size].label} staff`,
    company.phone?.replace(/[- ]/g, (gap) =>
      gap === "-" ? "\u2011" : "\u00a0",
    ) ?? "no phone",
  ]
    .filter(Boolean)
    .join(" · ");
}

/** Tops up today's list from the top of the list on screen, skipping anything already saved. */
function FillToday({
  room,
  candidates,
}: {
  room: number;
  candidates: Company[];
}) {
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);
  const next = candidates.slice(0, Math.max(room, 0));
  if (!next.length) return null;
  return (
    <>
      <Button
        disabled={pending}
        onClick={() =>
          start(async () => {
            setFailed(false);
            await addToToday(next.map((company) => company.id)).catch(() =>
              setFailed(true),
            );
          })
        }
      >
        {next.length === 1
          ? "Add 1 to today"
          : `Add the first ${next.length} to today`}
      </Button>
      {failed && (
        <p role="alert" className="text-negative">
          Those were not saved. Try again.
        </p>
      )}
    </>
  );
}
