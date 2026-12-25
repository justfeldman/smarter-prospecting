import Link from "next/link";
import { formatDate } from "@/lib/format";
import { CONFIDENCE_LABELS, SIGNAL_LABELS } from "@/lib/labels";
import type { Signal } from "@/types";

export function SignalList({
  signals,
  showCompany = false,
}: {
  signals: Signal[];
  showCompany?: boolean;
}) {
  if (signals.length === 0) {
    return <p className="px-4 py-6 text-muted">No signals recorded yet.</p>;
  }

  return (
    <ul className="divide-y divide-line">
      {signals.map((signal) => (
        <li
          key={signal.id}
          className="relative grid grid-cols-[3.25rem_minmax(0,1fr)] gap-x-2 px-4 py-3"
        >
          <time
            dateTime={signal.occurredOn}
            className="text-xs leading-5 text-muted tabular-nums"
          >
            {formatDate(signal.occurredOn)}
          </time>
          <div>
            {showCompany && (
              <Link
                href={`/prospects/${signal.companySlug}`}
                className="font-semibold after:absolute after:inset-0 hover:text-accent-strong"
              >
                {signal.companyName}
              </Link>
            )}
            <p>{signal.headline}</p>
            <p className="mt-0.5 text-xs text-muted">
              {SIGNAL_LABELS[signal.type]} · {signal.provenance.source} ·{" "}
              {CONFIDENCE_LABELS[signal.provenance.confidence]}
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}
