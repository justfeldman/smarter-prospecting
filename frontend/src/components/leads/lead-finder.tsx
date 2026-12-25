"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import Link from "next/link";
import { OwnershipDetails } from "@/components/ownership/ownership-details";
import { useRefreshWhile } from "@/components/ownership/use-refresh-while";
import { Button } from "@/components/ui/button";
import { control, Field } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { StatStrip } from "@/components/ui/stat-strip";
import { Tag } from "@/components/ui/tag";
import { formatDate } from "@/lib/format";
import { CATEGORY_LABELS } from "@/lib/research";
import { OWNERSHIP_LABELS, summariseOwnership } from "@/lib/ownership";
import { errorMessage, researchApi } from "@/lib/research-api";
import {
  CLASSIFICATIONS,
  LEAD_FILTERS,
  type Classification,
  type Lead,
  type LeadDecision,
  type LeadFilter,
  type LeadStatus,
} from "@/types/verticals";
import { OWNERSHIPS, type OwnershipStatus } from "@/types/ownership";

const PAGE = 25;
const SIZES = [0, 5, 10, 20, 50, 100];
const STATUS_LABELS: Record<LeadStatus, string> = {
  new: "To review",
  prospect: "My prospects",
  being_worked: "Already being worked",
  not_a_fit: "Not a fit",
};
const CLASSIFICATION_LABELS: Record<Classification, string> = {
  target: "Target prospect",
  needs_review: "Needs review",
  large: "Large / institutional",
  non_target: "Non-target entity",
};
const FILTER_LABELS: Record<LeadFilter, string> = {
  chains: "Stock market companies",
  non_targets: "Carriers, banks and other non-targets",
  institutions: "Large institutions",
  duplicates: "Duplicate listings",
};
const ALL_ON: Record<LeadFilter, boolean> = {
  chains: true,
  non_targets: true,
  institutions: true,
  duplicates: true,
};
const AUTOMATIC = "automatic";
const secondary =
  "inline-flex h-10 items-center rounded-md px-3 font-medium text-accent-strong underline-offset-4 hover:underline disabled:text-muted";

function webAddress(website: string) {
  const url = /^https?:/i.test(website) ? website : `https://${website}`;
  return URL.canParse(url) ? url : null;
}

function LeadRow({
  lead,
  vertical,
  onChange,
  onError,
}: {
  lead: Lead;
  vertical: string;
  onChange: (lead: Lead) => void;
  onError: (message: string | null) => void;
}) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const website = lead.website && webAddress(lead.website);

  async function run(action: () => Promise<Lead>) {
    setSaving(true);
    onError(null);
    try {
      onChange(await action());
      router.refresh();
    } catch (reason) {
      onError(errorMessage(reason));
    } finally {
      setSaving(false);
    }
  }

  const pursue = () =>
    run(async () => {
      const { slug } = await researchApi.pursueLead(vertical, lead.id);
      return { ...lead, status: "prospect", companySlug: slug };
    });
  const decide = (decision: LeadDecision | null) =>
    run(async () => {
      await researchApi.decideLead(vertical, lead.id, decision);
      return { ...lead, status: decision ?? "new" };
    });

  const reclassify = (choice: string) =>
    run(() =>
      researchApi.classifyLead(
        vertical,
        lead.id,
        choice === AUTOMATIC ? null : (choice as Classification),
      ),
    );

  return (
    <li className="px-4 py-3 md:flex md:items-center md:justify-between md:gap-6">
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-2">
          <span className="min-w-0 break-words font-semibold">{lead.name}</span>
          {lead.isIdealSize && lead.classification === "target" && (
            <Tag tone="accent">Ideal size</Tag>
          )}
          {lead.trigger && <Tag tone="accent">Reason to call</Tag>}
          {lead.isNew && <Tag tone="accent">New this week</Tag>}
          {lead.status !== "new" && (
            <Tag tone={lead.status === "being_worked" ? "notice" : "neutral"}>
              {lead.status === "prospect"
                ? "In My Prospects"
                : STATUS_LABELS[lead.status]}
            </Tag>
          )}
        </p>
        <p className="text-xs text-muted">
          {lead.employeeRange
            ? `${lead.employeeRange} employees`
            : "Size not stated"}
          {lead.locationCount > 1 &&
            ` at the largest of ${lead.locationCount} listings`}
          {" · "}
          {lead.address}
        </p>
        <p className="flex flex-wrap gap-x-4 text-xs text-muted">
          <span>{lead.phone ?? "No phone listed"}</span>
          {website ? (
            <a
              href={website}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="break-all font-medium text-accent-strong underline underline-offset-2"
            >
              {lead.website}
            </a>
          ) : (
            <span>{lead.website ?? "No website listed"}</span>
          )}
        </p>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
          <select
            aria-label={`Classification of ${lead.name}`}
            className="h-10 rounded-md border border-line bg-surface px-2 text-base text-ink sm:h-8 sm:text-xs"
            value={lead.classification}
            disabled={saving}
            onChange={(e) => reclassify(e.target.value)}
          >
            {CLASSIFICATIONS.map((option) => (
              <option key={option} value={option}>
                {CLASSIFICATION_LABELS[option]}
              </option>
            ))}
            {lead.isManual && (
              <option value={AUTOMATIC}>Use automatic classification</option>
            )}
          </select>
          <span>{lead.classificationReason}</span>
        </div>
        {lead.trigger && (
          <p className="mt-1.5 break-words">
            {lead.trigger.statement}
            <span className="block text-xs text-muted">
              {CATEGORY_LABELS[lead.trigger.category]} ·{" "}
              {formatDate(lead.trigger.happenedOn, "long")}. Sources are on the
              vertical&rsquo;s dashboard
            </span>
          </p>
        )}
        <details className="group mt-1">
          <summary className="inline-flex min-h-10 cursor-pointer items-center text-xs text-muted sm:min-h-8">
            <span className="mr-1.5 group-open:rotate-90" aria-hidden>
              &#9656;
            </span>
            <span className="min-w-0 break-words">
              Ownership:{" "}
              <span className="font-medium text-ink">
                {summariseOwnership(lead.ownership)}
              </span>
            </span>
          </summary>
          <div className="mb-2 mt-1 max-w-3xl">
            <OwnershipDetails
              ownership={lead.ownership}
              path={`/verticals/${vertical}/leads/${lead.id}`}
              onChange={(ownership) => onChange({ ...lead, ownership })}
            />
          </div>
        </details>
      </div>
      <div className="mt-2 flex shrink-0 flex-wrap items-center gap-1 md:mt-0">
        {lead.status === "new" && (
          <>
            <Button
              onClick={pursue}
              disabled={saving}
              aria-label={`Pursue ${lead.name}`}
            >
              Pursue
            </Button>
            <button
              type="button"
              className={secondary}
              disabled={saving}
              onClick={() => decide("being_worked")}
            >
              Being worked
            </button>
            <button
              type="button"
              className={secondary}
              disabled={saving}
              onClick={() => decide("not_a_fit")}
            >
              Not a fit
            </button>
          </>
        )}
        {lead.status === "prospect" && lead.companySlug && (
          <Link href={`/prospects/${lead.companySlug}`} className={secondary}>
            Open
          </Link>
        )}
        {(lead.status === "being_worked" || lead.status === "not_a_fit") && (
          <button
            type="button"
            className={secondary}
            disabled={saving}
            onClick={() => decide(null)}
          >
            Undo
          </button>
        )}
      </div>
    </li>
  );
}

export function LeadFinder({
  vertical,
  leads: loaded,
}: {
  vertical: string;
  leads: Lead[];
}) {
  const router = useRouter();
  const [edits, setEdits] = useState({
    loaded,
    leads: {} as Record<string, Lead>,
  });
  // Changes made here count until the page has loaded newer data.
  const changed = edits.loaded === loaded ? edits.leads : {};
  const [ownership, setOwnership] = useState<OwnershipStatus | "any">("any");
  const [queueing, setQueueing] = useState(false);
  const [filters, setFilters] = useState(ALL_ON);
  const [query, setQuery] = useState("");
  const [minSize, setMinSize] = useState(0);
  const [status, setStatus] = useState<LeadStatus>("new");
  const [shown, setShown] = useState(PAGE);
  const [error, setError] = useState<string | null>(null);

  const leads = loaded.map((lead) => changed[lead.id] ?? lead);
  // Only leads nobody has acted on are hidden.
  const hides = (lead: Lead, on: Record<LeadFilter, boolean>) =>
    lead.status === "new" && lead.hiddenBy !== null && on[lead.hiddenBy];
  const potential = leads.filter((lead) => !hides(lead, filters));
  const words = query.trim().toLowerCase();
  const matching = potential.filter(
    (lead) =>
      lead.status === status &&
      (ownership === "any" || lead.ownership.ownership === ownership) &&
      (minSize === 0 || (lead.minEmployees ?? 0) >= minSize) &&
      `${lead.name} ${lead.address}`.toLowerCase().includes(words),
  );

  const checking = leads.filter((lead) => lead.ownership.isChecking).length;
  const unchecked = potential.filter(
    ({ ownership: o }) => o.checkedAt === null && !o.isChecking,
  ).length;
  useRefreshWhile(checking > 0);

  async function checkAll() {
    setQueueing(true);
    setError(null);
    try {
      await researchApi.checkVertical(vertical);
      router.refresh();
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setQueueing(false);
    }
  }

  return (
    <>
      <StatStrip
        className="mb-3 grid-cols-3"
        stats={[
          { label: "Discovered", value: String(leads.length) },
          { label: "Hidden", value: String(leads.length - potential.length) },
          { label: "Potential", value: String(potential.length) },
        ]}
      />
      <fieldset className="mb-4 rounded-lg border border-line bg-surface px-4 pb-2 pt-1">
        <legend className="px-1 text-xs text-muted">Hide</legend>
        <div className="grid gap-x-6 sm:grid-cols-2">
          {LEAD_FILTERS.map((filter) => (
            <label
              key={filter}
              className="flex min-h-10 cursor-pointer items-center gap-2.5"
            >
              <input
                type="checkbox"
                className="size-4 accent-accent"
                checked={filters[filter]}
                onChange={(e) => {
                  setFilters({ ...filters, [filter]: e.target.checked });
                  setShown(PAGE);
                }}
              />
              {FILTER_LABELS[filter]}
              <span className="ml-auto text-xs text-muted tabular-nums">
                {
                  leads.filter(
                    (l) => l.status === "new" && l.hiddenBy === filter,
                  ).length
                }
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="mb-3 grid grid-cols-2 gap-3 lg:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))]">
        <div className="col-span-2 lg:col-span-1">
          <Field label="Search">
            <input
              type="search"
              className={control}
              placeholder="Name, street or postal code"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setShown(PAGE);
              }}
            />
          </Field>
        </div>
        <Field label="Employees">
          <select
            className={control}
            value={minSize}
            onChange={(e) => {
              setMinSize(Number(e.target.value));
              setShown(PAGE);
            }}
          >
            {SIZES.map((size) => (
              <option key={size} value={size}>
                {size ? `${size} or more` : "Any size"}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Ownership">
          <select
            className={control}
            value={ownership}
            onChange={(e) => {
              setOwnership(e.target.value as OwnershipStatus | "any");
              setShown(PAGE);
            }}
          >
            <option value="any">Any</option>
            {OWNERSHIPS.map((option) => (
              <option key={option} value={option}>
                {OWNERSHIP_LABELS[option]} (
                {
                  potential.filter(
                    (l) =>
                      l.status === status && l.ownership.ownership === option,
                  ).length
                }
                )
              </option>
            ))}
          </select>
        </Field>
        <Field label="Status">
          <select
            className={control}
            value={status}
            onChange={(e) => {
              setStatus(e.target.value as LeadStatus);
              setShown(PAGE);
            }}
          >
            {(Object.keys(STATUS_LABELS) as LeadStatus[]).map((option) => (
              <option key={option} value={option}>
                {STATUS_LABELS[option]} (
                {potential.filter((l) => l.status === option).length})
              </option>
            ))}
          </select>
        </Field>
      </div>
      {error && <Notice>{error}</Notice>}
      <div className="mb-2 flex min-h-10 flex-wrap items-center justify-between gap-x-4 text-xs text-muted">
        <p role="status">
          {matching.length} {matching.length === 1 ? "business" : "businesses"},
          ideal size first, then largest
          {checking > 0 && `. Checking ownership, ${checking} to go`}
        </p>
        {unchecked > 0 && (
          <button
            type="button"
            className={`${secondary} text-sm`}
            disabled={queueing}
            onClick={checkAll}
          >
            Check ownership of {unchecked} not checked yet
          </button>
        )}
      </div>
      <div className="rounded-lg border border-line bg-surface">
        {matching.length > 0 ? (
          <ul className="divide-y divide-line">
            {matching.slice(0, shown).map((lead) => (
              <LeadRow
                key={lead.id}
                lead={lead}
                vertical={vertical}
                onError={setError}
                onChange={(next) =>
                  setEdits((all) => ({
                    loaded,
                    leads: {
                      ...(all.loaded === loaded ? all.leads : {}),
                      [next.id]: next,
                    },
                  }))
                }
              />
            ))}
          </ul>
        ) : (
          <p className="px-4 py-8 text-center text-muted">
            No businesses match.
          </p>
        )}
        {matching.length > shown && (
          <div className="border-t border-line px-4 py-2 text-center">
            <button
              type="button"
              className={secondary}
              onClick={() => setShown(shown + PAGE)}
            >
              Show more
            </button>
          </div>
        )}
      </div>
    </>
  );
}
