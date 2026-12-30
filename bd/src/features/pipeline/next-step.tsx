"use client";

import { useState, useTransition } from "react";
import { saveFollowUp, saveOwner, saveStage } from "@/app/actions";
import { control } from "@/components/ui";
import type { CompanyRecord, Stage } from "@/data/model";
import { canDecide } from "@/data/seniority";
import { STAGE_KEYS, STAGES } from "./stages";
import { nextActionOf, stepOf } from "./steps";

/** One status, one person, one next step and its day. */
export function NextStepBar({
  record,
  todayName,
  onChange,
}: {
  record: CompanyRecord;
  todayName: string;
  onChange: () => void;
}) {
  const { company, pipeline, contacts, linkedin, ownerId, members } = record;
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);
  const run = (work: () => Promise<unknown>) =>
    start(async () => {
      setFailed(false);
      await work().catch(() => setFailed(true));
      onChange();
    });
  const step = stepOf(
    company,
    pipeline,
    { hasDecisionMaker: contacts.some(({ title }) => canDecide(title)) },
    linkedin,
  );
  const followUp = pipeline?.followUp;
  const isLate = !!followUp && followUp <= todayName && step !== "closed";
  const field = "grid min-w-0 gap-1";
  return (
    <section
      aria-label="Next step"
      className="grid grid-cols-[minmax(0,1fr)] gap-3 rounded-md bg-accent-soft px-4 py-3"
    >
      <p className="text-base font-semibold">
        {nextActionOf(step, pipeline)}
        {isLate && (
          <span className="font-medium text-negative">
            {followUp === todayName ? ", today" : `, due since ${followUp}`}
          </span>
        )}
      </p>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(9.5rem,1fr))] gap-3">
        <label className={field}>
          <span className="text-muted">Status</span>
          <select
            className={`${control} w-full`}
            disabled={pending}
            value={pipeline?.stage ?? ""}
            onChange={(event) => {
              const stage = (event.target.value || null) as Stage | null;
              run(() => saveStage(company.id, stage));
            }}
          >
            <option value="">Not started</option>
            {STAGE_KEYS.map((key) => (
              <option key={key} value={key}>
                {STAGES[key].label}
              </option>
            ))}
          </select>
        </label>
        {members.length > 1 && (
          <label className={field}>
            <span className="text-muted">Assigned to</span>
            <select
              className={`${control} w-full`}
              disabled={pending}
              value={ownerId ?? ""}
              onChange={(event) => {
                const next = event.target.value || null;
                run(() => saveOwner(company.id, next));
              }}
            >
              <option value="">Nobody</option>
              {members.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        )}
        {pipeline && pipeline.stage !== "notFit" && (
          <label className={field}>
            <span className="text-muted">Next step on</span>
            <input
              key={followUp}
              type="date"
              className={`${control} w-full`}
              defaultValue={followUp ?? ""}
              onChange={(event) => {
                const date = event.target.value;
                run(() => saveFollowUp(company.id, date || null));
              }}
            />
          </label>
        )}
      </div>
      {failed && (
        <p role="alert" className="text-negative">
          That was not saved. Try again.
        </p>
      )}
    </section>
  );
}
