import Link from "next/link";
import { formatNumber } from "@/lib/format";
import type { Vertical } from "@/types/verticals";

const FIGURES = [
  ["Potential", "potentialCount"],
  ["Prospects", "prospectCount"],
  ["Conversations", "conversationCount"],
] as const;

export function VerticalCard({ vertical }: { vertical: Vertical }) {
  return (
    <section className="flex flex-col rounded-lg border border-line bg-surface">
      <div className="flex-1 px-4 pt-4">
        <h2 className="text-[17px] font-semibold">
          <Link
            href={`/verticals/${vertical.slug}`}
            className="underline-offset-4 hover:underline"
          >
            {vertical.name}
          </Link>
        </h2>
        <p className="text-xs text-muted">{vertical.territory}</p>
        <p className="mt-2">{vertical.goal}</p>
      </div>
      <dl className="mt-4 grid grid-cols-3 border-y border-line px-4 py-3">
        {FIGURES.map(([label, key]) => (
          <div key={key}>
            <dt className="text-xs text-muted">{label}</dt>
            <dd className="text-lg font-semibold tabular-nums">
              {formatNumber(vertical[key])}
            </dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-wrap gap-x-5 px-4 py-1 font-medium text-accent-strong">
        <Link
          href={`/verticals/${vertical.slug}`}
          className="inline-flex min-h-10 items-center underline-offset-4 hover:underline"
        >
          Open dashboard
        </Link>
        <Link
          href={`/leads?vertical=${vertical.slug}`}
          className="inline-flex min-h-10 items-center underline-offset-4 hover:underline"
        >
          Find leads
        </Link>
      </div>
    </section>
  );
}
