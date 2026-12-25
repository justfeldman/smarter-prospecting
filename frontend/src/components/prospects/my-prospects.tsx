"use client";

import { useState } from "react";
import { control, Field } from "@/components/ui/field";
import { Panel } from "@/components/ui/panel";
import { STAGE_LABELS } from "@/lib/labels";
import { PROSPECT_STAGES } from "@/types";
import type { PursuedCompany, Vertical } from "@/types/verticals";
import { PursuedList } from "./pursued-list";

const ALL = "all";

export function MyProspects({
  companies,
  verticals,
}: {
  companies: PursuedCompany[];
  verticals: Vertical[];
}) {
  const [vertical, setVertical] = useState(ALL);
  const [stage, setStage] = useState(ALL);
  const visible = companies.filter(
    (c) =>
      (vertical === ALL || c.verticalSlug === vertical) &&
      (stage === ALL || c.stage === stage),
  );
  const filtered = visible.length < companies.length;

  return (
    <div className="grid gap-5">
      <div className="grid grid-cols-2 gap-3 md:max-w-xl">
        <Field label="Vertical">
          <select
            className={control}
            value={vertical}
            onChange={(e) => setVertical(e.target.value)}
          >
            <option value={ALL}>All verticals</option>
            {verticals.map((v) => (
              <option key={v.slug} value={v.slug}>
                {v.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Stage">
          <select
            className={control}
            value={stage}
            onChange={(e) => setStage(e.target.value)}
          >
            <option value={ALL}>All stages</option>
            {PROSPECT_STAGES.map((option) => (
              <option key={option} value={option}>
                {STAGE_LABELS[option]}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Panel title="Reason to call now">
        <PursuedList
          companies={visible.filter((c) => c.trigger)}
          empty="None yet. Research a prospect to look for recent developments."
        />
      </Panel>
      <Panel title="Good fit, no trigger yet">
        <PursuedList
          companies={visible.filter((c) => !c.trigger)}
          empty={
            filtered
              ? "No prospects match these filters."
              : "Choose businesses to pursue in Lead Finder and they appear here."
          }
        />
      </Panel>
    </div>
  );
}
