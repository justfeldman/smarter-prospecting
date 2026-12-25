"use client";

import { useState, type ReactNode } from "react";
import { STAGE_LABELS } from "@/lib/labels";
import { latestFinancials } from "@/lib/metrics";
import { PROSPECT_STAGES, type Prospect } from "@/types";
import { ProspectTable } from "./prospect-table";

const ALL = "all";
const NO_FILTERS = { query: "", stage: ALL, industry: ALL };

const revenue = (p: Prospect) =>
  latestFinancials(p.company.financials)?.current.revenue ??
  Number.MIN_SAFE_INTEGER;
const growth = (p: Prospect) =>
  latestFinancials(p.company.financials)?.metrics.revenueGrowth ??
  Number.MIN_SAFE_INTEGER;

const SORTS = {
  fit: {
    label: "Fit score",
    compare: (a: Prospect, b: Prospect) =>
      (b.fitScore ?? -1) - (a.fitScore ?? -1),
  },
  revenue: {
    label: "Revenue",
    compare: (a: Prospect, b: Prospect) => revenue(b) - revenue(a),
  },
  growth: {
    label: "Revenue growth",
    compare: (a: Prospect, b: Prospect) => growth(b) - growth(a),
  },
  name: {
    label: "Company name",
    compare: (a: Prospect, b: Prospect) =>
      a.company.name.localeCompare(b.company.name),
  },
};
type SortKey = keyof typeof SORTS;

/* 16px text on phones stops iOS zooming in when a field is focused. */
const control =
  "h-10 w-full rounded-md border border-line bg-surface px-3 text-base text-ink sm:text-sm";

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="grid gap-1 text-xs text-muted">
      {label}
      {children}
    </label>
  );
}

export function ProspectExplorer({ prospects }: { prospects: Prospect[] }) {
  const [filters, setFilters] = useState(NO_FILTERS);
  const [sort, setSort] = useState<SortKey>("fit");

  const industries = [
    ...new Set(prospects.flatMap((p) => p.company.industry ?? [])),
  ].sort();
  const query = filters.query.trim().toLowerCase();
  const visible = prospects
    .filter(
      ({ company, stage, owner }) =>
        (filters.stage === ALL || stage === filters.stage) &&
        (filters.industry === ALL || company.industry === filters.industry) &&
        [company.name, company.headquarters, company.industry, owner].some(
          (text) => text?.toLowerCase().includes(query),
        ),
    )
    .sort(SORTS[sort].compare);

  return (
    <>
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))]">
        <div className="col-span-2 lg:col-span-1">
          <Field label="Search">
            <input
              type="search"
              className={control}
              placeholder="Company, location or owner"
              value={filters.query}
              onChange={(e) =>
                setFilters({ ...filters, query: e.target.value })
              }
            />
          </Field>
        </div>
        <Field label="Stage">
          <select
            className={control}
            value={filters.stage}
            onChange={(e) => setFilters({ ...filters, stage: e.target.value })}
          >
            <option value={ALL}>All stages</option>
            {PROSPECT_STAGES.map((stage) => (
              <option key={stage} value={stage}>
                {STAGE_LABELS[stage]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Industry">
          <select
            className={control}
            value={filters.industry}
            onChange={(e) =>
              setFilters({ ...filters, industry: e.target.value })
            }
          >
            <option value={ALL}>All industries</option>
            {industries.map((industry) => (
              <option key={industry}>{industry}</option>
            ))}
          </select>
        </Field>
        <div className="col-span-2 lg:col-span-1">
          <Field label="Sort by">
            <select
              className={control}
              value={sort}
              onChange={(e) => setSort(e.target.value as SortKey)}
            >
              {Object.entries(SORTS).map(([key, { label }]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
        </div>
      </div>

      <p role="status" className="mb-2 text-xs text-muted">
        Showing {visible.length} of {prospects.length} prospects
      </p>
      <div className="rounded-lg border border-line bg-surface">
        {visible.length > 0 ? (
          <ProspectTable prospects={visible} detailed />
        ) : (
          <div className="px-4 py-10 text-center">
            <p className="font-medium">No prospects match these filters</p>
            <button
              type="button"
              className="mt-2 min-h-10 px-3 font-medium text-accent-strong underline underline-offset-4"
              onClick={() => setFilters(NO_FILTERS)}
            >
              Clear filters
            </button>
          </div>
        )}
      </div>
    </>
  );
}
