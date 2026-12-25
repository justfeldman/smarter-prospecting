"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { control, Field } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { Tag } from "@/components/ui/tag";
import { errorMessage, researchApi } from "@/lib/research-api";
import type { Lead, LeadDecision, LeadStatus } from "@/types/verticals";

const PAGE = 25;
const SIZES = [0, 5, 10, 20, 50, 100];
const STATUS_LABELS: Record<LeadStatus, string> = {
  new: "To review",
  prospect: "My prospects",
  being_worked: "Already being worked",
  not_a_fit: "Not a fit",
};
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

  return (
    <li className="px-4 py-3 md:flex md:items-center md:justify-between md:gap-6">
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-2">
          <span className="min-w-0 break-words font-semibold">{lead.name}</span>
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
  const [changed, setChanged] = useState<Record<string, Lead>>({});
  const [query, setQuery] = useState("");
  const [minSize, setMinSize] = useState(0);
  const [status, setStatus] = useState<LeadStatus>("new");
  const [shown, setShown] = useState(PAGE);
  const [error, setError] = useState<string | null>(null);

  const leads = loaded.map((lead) => changed[lead.id] ?? lead);
  const words = query.trim().toLowerCase();
  const matching = leads.filter(
    (lead) =>
      lead.status === status &&
      (minSize === 0 || (lead.minEmployees ?? 0) >= minSize) &&
      `${lead.name} ${lead.address}`.toLowerCase().includes(words),
  );

  return (
    <>
      <div className="mb-3 grid grid-cols-2 gap-3 lg:grid-cols-[minmax(0,2fr)_repeat(2,minmax(0,1fr))]">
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
                {leads.filter((l) => l.status === option).length})
              </option>
            ))}
          </select>
        </Field>
      </div>
      {error && <Notice>{error}</Notice>}
      <p role="status" className="mb-2 text-xs text-muted">
        {matching.length} {matching.length === 1 ? "business" : "businesses"},
        largest first
      </p>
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
                  setChanged((all) => ({ ...all, [next.id]: next }))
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
