import { SOURCE_STATUS_LABELS } from "@/lib/research";
import type { ResearchSource } from "@/types/research";

const DOTS = {
  pending: "bg-line",
  collecting: "bg-accent motion-safe:animate-pulse",
  collected: "bg-accent",
  empty: "border border-accent",
  unavailable: "bg-notice",
  not_configured: "border border-notice",
  skipped: "border border-muted",
};

export function SourceProgress({ sources }: { sources: ResearchSource[] }) {
  return (
    <ul className="grid gap-3 px-4 py-4">
      {sources.map(({ source, label, status, detail }) => (
        <li key={source} className="grid grid-cols-[0.75rem_1fr] gap-x-2">
          <span
            aria-hidden
            className={`mt-1.5 size-2.5 rounded-full ${DOTS[status]}`}
          />
          <div>
            <p className="font-medium">{label}</p>
            <p className="text-xs text-muted">
              {SOURCE_STATUS_LABELS[status]}
              {detail && detail !== SOURCE_STATUS_LABELS[status]
                ? `: ${detail}`
                : ""}
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}
