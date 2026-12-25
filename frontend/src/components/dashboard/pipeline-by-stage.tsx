import { STAGE_LABELS } from "@/lib/labels";
import { PROSPECT_STAGES, type ProspectStage } from "@/types";

export function PipelineByStage({
  counts,
}: {
  counts: Record<ProspectStage, number>;
}) {
  const max = Math.max(1, ...Object.values(counts));

  return (
    <ul className="grid gap-3 px-4 py-4">
      {PROSPECT_STAGES.map((stage) => (
        <li
          key={stage}
          className="grid grid-cols-[5.5rem_minmax(0,1fr)] items-center gap-3"
        >
          <span>{STAGE_LABELS[stage]}</span>
          <span className="flex items-center gap-2 pr-6">
            <span
              aria-hidden
              className="h-4 rounded-r bg-accent"
              style={{ width: `${(counts[stage] / max) * 100}%` }}
            />
            <span className="font-semibold tabular-nums">{counts[stage]}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
