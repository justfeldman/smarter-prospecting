"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { control } from "@/components/ui/field";
import { STAGE_LABELS } from "@/lib/labels";
import { errorMessage, researchApi } from "@/lib/research-api";
import { PROSPECT_STAGES, type ProspectStage } from "@/types";

export function StageSelect({
  slug,
  stage: saved,
}: {
  slug: string;
  stage: ProspectStage;
}) {
  const router = useRouter();
  const [stage, setStage] = useState(saved);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function change(next: ProspectStage) {
    const previous = stage;
    setStage(next);
    setSaving(true);
    setError(null);
    try {
      await researchApi.setStage(slug, next);
      router.refresh();
    } catch (reason) {
      setStage(previous);
      setError(errorMessage(reason));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <select
        aria-label="Stage"
        className={control}
        value={stage}
        disabled={saving}
        onChange={(e) => change(e.target.value as ProspectStage)}
      >
        {PROSPECT_STAGES.map((option) => (
          <option key={option} value={option}>
            {STAGE_LABELS[option]}
          </option>
        ))}
      </select>
      {error && (
        <p role="alert" className="mt-1 text-xs text-negative">
          {error}
        </p>
      )}
    </>
  );
}
