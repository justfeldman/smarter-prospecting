import type { FitSummary } from "@/data/model";
import { PRIORITIES } from "./score";

const STYLE = {
  high: "bg-accent text-white",
  medium: "bg-accent-soft text-accent-strong",
  low: "bg-subtle text-muted",
};

/** Priority in words with its score, or why there is none. */
export function FitBadge({ fit }: { fit?: FitSummary }) {
  if (fit?.priority && fit.score !== null)
    return (
      <span
        className={`inline-block shrink-0 whitespace-nowrap rounded px-1.5 py-0.5 text-xs font-medium tabular-nums ${STYLE[fit.priority]}`}
      >
        {PRIORITIES[fit.priority].label} {fit.score}
      </span>
    );
  return (
    <span className="shrink-0 whitespace-nowrap text-xs text-muted">
      {fit?.status === "queued"
        ? "Checking"
        : fit?.status === "unavailable"
          ? "Site not readable"
          : "Not checked"}
    </span>
  );
}
