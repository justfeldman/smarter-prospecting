export interface Stat {
  label: string;
  value: string;
  detail?: string;
  tone?: "neutral" | "positive" | "negative";
}

const TONES = {
  neutral: "text-muted",
  positive: "text-positive",
  negative: "text-negative",
};

/** A row of headline figures sharing one surface. */
export function StatStrip({
  stats,
  className = "",
}: {
  stats: Stat[];
  className?: string;
}) {
  return (
    <dl
      className={`grid gap-px overflow-hidden rounded-lg border border-line bg-line ${className}`}
    >
      {stats.map(({ label, value, detail, tone = "neutral" }) => (
        <div key={label} className="flex flex-col bg-surface px-4 py-3.5">
          <dt className="text-muted">{label}</dt>
          <dd className="mt-1 text-2xl font-semibold tracking-tight">
            {value}
          </dd>
          {detail && (
            <dd className={`mt-0.5 text-xs ${TONES[tone]}`}>{detail}</dd>
          )}
        </div>
      ))}
    </dl>
  );
}
