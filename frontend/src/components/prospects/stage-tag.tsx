import { Tag } from "@/components/ui/tag";
import { STAGE_LABELS } from "@/lib/labels";
import type { ProspectStage } from "@/types";

export function StageTag({ stage }: { stage: ProspectStage }) {
  const early = stage === "identified" || stage === "researching";
  return <Tag tone={early ? "neutral" : "accent"}>{STAGE_LABELS[stage]}</Tag>;
}
