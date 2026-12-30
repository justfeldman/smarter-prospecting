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
  filterCompanies,
  type Filters,
  type Fits,
  NO_FILTERS,
  type Sort,
  sortCompanies,
} from "./filters";
import {
  type Company,
  DAILY_TARGET,
  type Pipeline,
  type SavedList,
} from "@/data/model";
import { CheckButton } from "@/features/fit/check-button";
import { STAGES } from "@/features/pipeline/stages";
import { FitBadge } from "@/features/fit/fit-badge";
import { describe } from "@/features/companies/company-table";
import type { Bounds } from "./business-map";
import { CompanyProfile } from "@/features/companies/company-profile";
import { COUNTRIES, type Country } from "@/lib/countries";
import { Messenger } from "@/features/instagram/messenger";
import { Spotlight } from "@/features/spotlight/panel";
import { MapLegend } from "./map-legend";
import { pinLooks } from "./pin-looks";
import { FilterBar } from "./filter-bar";
import { Button, control, quietButton } from "@/components/ui";

const BusinessMap = dynamic(() => import("./business-map"), { ssr: false });
const ROWS = 100;

// Kept while the app is open, so a visit to Outbound does not lose your place.
type Loaded = Partial<Record<Country, CompaniesResponse>>;
const fresh = (): { data: Loaded; country: Country; filters: Filters } => ({
  data: {},
  country: "CA",
  filters: NO_FILTERS,
});
const memory = fresh();
/** The next visit reads the businesses again. */
export const forgetMap = () => Object.assign(memory, fresh());

export function MapExplorer({
  lists,
  memberships,
  fits,
  pipelines,
  todayName,
}: {
  lists: SavedList[];
  memberships: Record<string, string[]>;
  fits: Fits;
  pipelines: Record<string, Pipeline>;
  todayName: string;
}) {
  const [loaded, setLoaded] = useState(memory.data);
  const [country, setCountry] = useState(memory.country);
  const data = loaded[country];
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [filters, setFilters] = useState(memory.filters);
  const [sort, setSort] = useState<Sort>("fit");
  const [inView, setInView] = useState(false);
  const [bounds, setBounds] = useState<Bounds | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [place, setPlace] = useState<string[] | null>(null);
  const [rows, setRows] = useState(ROWS);
  const [phoneView, setPhoneView] = useState<"map" | "list">("map");

  // One at a time: together they would hide the map. A phone has no Spotlight.
  const [floating, setFloating] = useState<"spotlight" | "messages" | null>(
    "spotlight",
  );
  const toggle = (which: "spotlight" | "messages") =>
    setFloating(floating === which ? null : which);

  useEffect(() => {
    // An empty country may have been opened since.
    if (memory.data[country]?.readAt) return;
    let current = true;
    fetch(`/api/companies?country=${country}`)
      .then((response) => {
        if (!response.ok) throw new Error(String(response.status));
        return response.json() as Promise<CompaniesResponse>;
      })
      .then((result) => {
        memory.data = { ...memory.data, [country]: result };
        if (current) setLoaded(memory.data);
      })
      .catch(() => current && setFailed(true));
    return () => {
      current = false;
    };
  }, [attempt, country]);

  const companies = useMemo(() => data?.companies ?? [], [data]);
  const byId = useMemo(
    () => new Map(companies.map((c) => [c.id, c])),
    [companies],
  );
  // Pins show what has been looked at: picked for a list, or given a status.
  const reviewed = useMemo(
    () => new Set([...Object.keys(memberships), ...Object.keys(pipelines)]),
    [memberships, pipelines],
  );
  const saved = useMemo(() => new Set(Object.keys(memberships)), [memberships]);
  const looks = useMemo(
    () => pinLooks(companies, pipelines, saved, fits, todayName),
    [companies, pipelines, saved, fits, todayName],
  );
  const settled = useDeferredValue(filters);
  const matching = useMemo(
    () => filterCompanies(companies, settled, saved, fits, pipelines),
    [companies, settled, saved, fits, pipelines],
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
    return sortCompanies(visible, sort, fits);
  }, [matching, place, byId, inView, bounds, sort, fits]);
  const queued = Object.values(fits).filter(
    ({ status }) => status === "queued",
  ).length;

  const daily = lists.find((list) => list.isDaily && list.name === todayName);
  const selected = selectedId ? (byId.get(selectedId) ?? null) : null;

  const changeFilters = (next: Filters) => {
    memory.filters = next;
    setFilters(next);
    setPlace(null);
    setSelectedId(null);
    setRows(ROWS);
  };
  const changeCountry = (next: Country) => {
    memory.country = next;
    setCountry(next);
    setFailed(false);
    setBounds(null);
    // A province means nothing in another country.
    changeFilters(
      filters.provinces.size
        ? { ...filters, provinces: new Set<string>() }
        : filters,
    );
  };
  const pick = (ids: string[]) => {
    setPlace(ids.length > 1 ? ids : null);
    setSelectedId(ids.length === 1 ? ids[0] : null);
    setPhoneView("list");
  };

  return (
    <div className="flex h-full flex-col">
      <h1 className="sr-only">Prospecting map</h1>
      <FilterBar
        country={country}
        onCountry={changeCountry}
        filters={filters}
        onChange={changeFilters}
      />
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
            country={country}
            companies={matching}
            looks={looks}
            selected={selected}
            onPick={pick}
            onMove={setBounds}
          />
          <MapLegend
            companies={companies}
            pipelines={pipelines}
            chosen={filters.pins}
            onChange={(pins) => changeFilters({ ...filters, pins })}
          />
          <div className="pointer-events-none absolute bottom-10 right-3 z-10 flex max-h-[calc(100%-7.5rem)] w-80 max-w-[calc(100%-1.5rem)] flex-col items-end gap-2">
            <Spotlight
              country={country}
              isOpen={floating === "spotlight"}
              onToggle={() => toggle("spotlight")}
              onShow={(id) => pick([id])}
            />
            <Messenger
              key={country}
              country={country}
              isOpen={floating === "messages"}
              onToggle={() => toggle("messages")}
            />
          </div>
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
                `Loading businesses from across ${COUNTRIES[country].label}. The first time can take a minute or two.`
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
              Today’s {DAILY_TARGET}:{" "}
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
              <CompanyProfile
                key={selected.id}
                id={selected.id}
                todayName={todayName}
              />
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
                      <option value="fit">Best fit</option>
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
                <CheckButton
                  queued={queued}
                  unchecked={listed
                    .filter(({ id }) => !fits[id])
                    .map(({ id }) => id)}
                />
                <FillToday
                  room={DAILY_TARGET - (daily?.count ?? 0)}
                  candidates={listed.filter(
                    ({ id }) =>
                      !saved.has(id) &&
                      fits[id]?.score &&
                      pipelines[id]?.stage !== "notFit",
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
                        <span className="min-w-0 break-words">
                          {company.name}
                          {reviewed.has(company.id) && (
                            <span className="ml-2 text-xs text-notice">
                              {pipelines[company.id]
                                ? STAGES[pipelines[company.id].stage].label
                                : "Saved"}
                            </span>
                          )}
                        </span>
                        <FitBadge fit={fits[company.id]} />
                      </span>
                      <span className="block text-muted">
                        {describe(company)}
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
                    {data.readAt
                      ? "No businesses match. Clear a filter to see more."
                      : "No state is open yet. The engine on the AI tab opens them one by one."}
                  </li>
                )}
              </ul>
            </>
          )}
          {data?.readAt && (
            <p className="border-t border-line px-4 py-2 text-xs text-muted">
              Overture Maps, read {data.readAt.slice(0, 10)}. Only businesses
              with their own website. Not every business is listed.
            </p>
          )}
        </aside>
      </div>
    </div>
  );
}

/** Tops up today's list with the best checked companies on screen that are not saved yet. */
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
          ? "Add the best 1 to today"
          : `Add the best ${next.length} to today`}
      </Button>
      {failed && (
        <p role="alert" className="text-negative">
          Those were not saved. Try again.
        </p>
      )}
    </>
  );
}
