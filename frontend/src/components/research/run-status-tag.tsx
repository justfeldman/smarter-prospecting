import { Tag } from "@/components/ui/tag";
import { RUN_STATUS_LABELS } from "@/lib/research";
import type { RunStatus } from "@/types/research";

export function RunStatusTag({ status }: { status: RunStatus }) {
  const tone =
    status === "failed"
      ? "notice"
      : status === "completed"
        ? "accent"
        : "neutral";
  return <Tag tone={tone}>{RUN_STATUS_LABELS[status]}</Tag>;
}
