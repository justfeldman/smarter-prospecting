import type { HistoryItem } from "@/data/model";

/** What happened to this company's record, by the user or by the app. */
export function CompanyHistory({ items }: { items: HistoryItem[] }) {
  if (!items.length) return null;
  return (
    <details>
      <summary className="cursor-pointer font-semibold">History</summary>
      <ul className="mt-1 grid gap-1">
        {items.map(({ at, text, byUser, by }, index) => (
          <li key={index} className="grid grid-cols-[6rem_1fr] gap-3">
            <time dateTime={at} className="tabular-nums text-muted">
              {at.slice(0, 10)}
            </time>
            <span className="min-w-0 break-words">
              {text}
              {byUser && <span className="text-muted"> ({by ?? "you"})</span>}
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}
