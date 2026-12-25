import { fitLabel } from "@/lib/fit";

export function FitScore({ score }: { score: number | null }) {
  if (score === null) return <span className="text-muted">Not scored</span>;

  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap">
      <span className="font-semibold tabular-nums">{score}</span>
      <span
        aria-hidden
        className="h-1.5 w-12 overflow-hidden rounded-full bg-accent-soft"
      >
        <span
          className="block h-full rounded-full bg-accent"
          style={{ width: `${score}%` }}
        />
      </span>
      <span className="text-xs text-muted">{fitLabel(score)}</span>
    </span>
  );
}
