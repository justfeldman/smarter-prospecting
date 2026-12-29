"use client";

import { useState, useTransition } from "react";
import { saveFollowUp, saveStage } from "@/app/actions";
import { control } from "@/components/ui";
import type { Pipeline, Stage } from "@/data/model";
import { LOGGED, STAGE_KEYS, STAGES } from "./stages";

/** One status per company, with a date to come back to it. */
export function StagePicker({
  companyId,
  pipeline,
  onChange,
}: {
  companyId: string;
  pipeline: Pipeline | null;
  onChange: () => void;
}) {
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);
  const run = (work: () => Promise<unknown>) =>
    start(async () => {
      setFailed(false);
      await work().catch(() => setFailed(true));
      onChange();
    });
  const choose = (stage: Stage) =>
    // Pressing the current status again clears it.
    run(() => saveStage(companyId, pipeline?.stage === stage ? null : stage));
  return (
    <section className="grid gap-2">
      <h3 className="font-semibold">Status</h3>
      <div role="group" aria-label="Status" className="flex flex-wrap gap-2">
        {STAGE_KEYS.filter(
          (key) => !LOGGED.includes(key) || pipeline?.stage === key,
        ).map((key) => {
          const active = pipeline?.stage === key;
          return (
            <button
              key={key}
              type="button"
              aria-pressed={active}
              title={STAGES[key].next}
              disabled={pending}
              onClick={() => choose(key)}
              className={`h-10 rounded-md border px-3 font-medium ${
                active
                  ? "border-accent bg-accent text-white"
                  : "border-line bg-surface hover:bg-subtle"
              }`}
            >
              {STAGES[key].label}
            </button>
          );
        })}
      </div>
      {pipeline?.stage && pipeline.stage !== "notFit" && (
        <label className="flex flex-wrap items-center gap-2">
          Follow up on
          <input
            key={pipeline.followUp}
            type="date"
            className={control}
            defaultValue={pipeline.followUp ?? ""}
            onChange={(event) => {
              const date = event.target.value;
              run(() => saveFollowUp(companyId, date || null));
            }}
          />
        </label>
      )}
      {failed && (
        <p role="alert" className="text-negative">
          That was not saved. Try again.
        </p>
      )}
    </section>
  );
}
