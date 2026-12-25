"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { control, Field } from "@/components/ui/field";
import { formatDate } from "@/lib/format";
import { CONFIDENCE_LABELS } from "@/lib/labels";
import { describeOwnership, OWNERSHIP_LABELS } from "@/lib/ownership";
import { SOURCE_STATUS_LABELS } from "@/lib/research";
import { errorMessage, researchApi } from "@/lib/research-api";
import {
  OWNERSHIPS,
  type Ownership,
  type OwnershipCorrection,
  type OwnershipEvidence,
  type OwnershipStatus,
} from "@/types/ownership";

const link =
  "break-words font-medium text-accent-strong underline underline-offset-2";
const secondary =
  "inline-flex h-10 items-center rounded-md px-3 font-medium text-accent-strong underline-offset-4 hover:underline disabled:text-muted";

function Quote({ item }: { item: OwnershipEvidence }) {
  return (
    <li className="border-l-2 border-line pl-3">
      <blockquote className="break-words">
        &ldquo;{item.quote}&rdquo;
      </blockquote>
      <p className="mt-0.5 text-xs text-muted">
        <a
          href={item.url}
          target="_blank"
          rel="noopener noreferrer nofollow"
          className={link}
        >
          {item.title}
        </a>
        {` · ${item.publisher} · Read ${formatDate(item.retrievedAt, "long")}`}
        {item.publishedOn &&
          ` · Published ${formatDate(item.publishedOn, "long")}`}
      </p>
    </li>
  );
}

function CorrectionForm({
  ownership,
  saving,
  onSave,
}: {
  ownership: Ownership;
  saving: boolean;
  onSave: (correction: OwnershipCorrection) => void;
}) {
  const [status, setStatus] = useState<OwnershipStatus>(ownership.ownership);
  const [parentName, setParentName] = useState(ownership.parentName ?? "");
  const [note, setNote] = useState(ownership.note ?? "");

  return (
    <form
      className="grid max-w-xl gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        onSave({ ownership: status, parentName, note });
      }}
    >
      <Field label="Ownership">
        <select
          className={control}
          value={status}
          onChange={(e) => setStatus(e.target.value as OwnershipStatus)}
        >
          {OWNERSHIPS.map((option) => (
            <option key={option} value={option}>
              {OWNERSHIP_LABELS[option]}
            </option>
          ))}
        </select>
      </Field>
      {status === "part_of_group" && (
        <Field label="Parent company, if known">
          <input
            className={control}
            maxLength={120}
            value={parentName}
            onChange={(e) => setParentName(e.target.value)}
          />
        </Field>
      )}
      <Field label="How do you know? (optional)">
        <input
          className={control}
          maxLength={500}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </Field>
      <div>
        <Button type="submit" disabled={saving}>
          Save correction
        </Button>
      </div>
    </form>
  );
}

/** The answer, what it rests on, and the way to correct it. */
export function OwnershipDetails({
  ownership,
  path,
  onChange,
}: {
  ownership: Ownership;
  /** The company's address in the API. */
  path: string;
  /** Called with what was saved, before the page loads newer data. */
  onChange: (ownership: Ownership) => void;
}) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => Promise<Ownership>) {
    setSaving(true);
    setError(null);
    try {
      onChange(await action());
      setEditing(false);
      router.refresh();
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setSaving(false);
    }
  }
  const correct = (correction: OwnershipCorrection) =>
    run(() => researchApi.correctOwnership(path, correction));

  const { checkedOwnership, checkedAt, isManual, decidedAt } = ownership;
  return (
    <div className="grid gap-3">
      <div>
        <p className="break-words font-semibold">
          {describeOwnership(ownership.ownership, ownership.parentName)}
        </p>
        {isManual && decidedAt && (
          <p className="break-words text-xs text-muted">
            Set by you on {formatDate(decidedAt, "long")}
            {ownership.note && `: ${ownership.note}`}
          </p>
        )}
      </div>

      {checkedOwnership && checkedAt ? (
        <div className="grid gap-2">
          <p className="break-words">
            {isManual &&
              `The sources gave: ${describeOwnership(checkedOwnership, ownership.checkedParentName)}. `}
            {ownership.reason}.
            {ownership.confidence &&
              ` ${CONFIDENCE_LABELS[ownership.confidence]}.`}
          </p>
          {ownership.evidence.length > 0 && (
            <>
              {checkedOwnership === "unknown" && (
                <p className="text-xs text-muted">
                  Clues, not proof of ownership:
                </p>
              )}
              <ul className="grid gap-2">
                {ownership.evidence.map((item) => (
                  <Quote key={item.url + item.quote} item={item} />
                ))}
              </ul>
            </>
          )}
          <ul className="text-xs text-muted">
            <li>Checked {formatDate(checkedAt, "long")}:</li>
            {ownership.sources.map((source) => (
              <li key={source.source} className="break-words">
                {source.label}: {SOURCE_STATUS_LABELS[source.status]}
                {!["collected", "empty"].includes(source.status) &&
                  ` (${source.detail})`}
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="text-muted">No source has been checked yet.</p>
      )}
      {ownership.error && !ownership.isChecking && (
        <p className="text-notice">
          The last check gave no answer. {ownership.error}
        </p>
      )}
      {error && (
        <p role="alert" className="text-negative">
          {error}
        </p>
      )}

      {editing && (
        <CorrectionForm
          ownership={ownership}
          saving={saving}
          onSave={correct}
        />
      )}
      <div className="-ml-3 flex flex-wrap">
        <button
          type="button"
          className={secondary}
          disabled={saving || ownership.isChecking}
          onClick={() => run(() => researchApi.checkOwnership(path))}
        >
          {ownership.isChecking
            ? "Checking sources"
            : checkedAt
              ? "Check again"
              : "Check sources"}
        </button>
        <button
          type="button"
          className={secondary}
          disabled={saving}
          onClick={() => setEditing(!editing)}
        >
          {editing ? "Cancel" : "Correct"}
        </button>
        {isManual && !editing && (
          <button
            type="button"
            className={secondary}
            disabled={saving}
            onClick={() => correct({ ownership: null })}
          >
            Use what the sources say
          </button>
        )}
      </div>
    </div>
  );
}
