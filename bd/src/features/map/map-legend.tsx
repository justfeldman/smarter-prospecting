import type { Company, Pipeline } from "@/data/model";
import { PIN_KEYS, type PinKind, pinOf, PINS } from "@/features/outreach/plan";
import { PinIcon } from "@/features/outreach/pin-icon";

/** What the colours mean. Pressing one shows only those companies. */
export function MapLegend({
  companies,
  pipelines,
  chosen,
  onChange,
}: {
  companies: readonly Company[];
  pipelines: Record<string, Pipeline>;
  chosen: ReadonlySet<PinKind>;
  onChange: (chosen: ReadonlySet<PinKind>) => void;
}) {
  const counts = new Map<PinKind, number>();
  for (const { id } of companies) {
    const kind = pinOf(pipelines[id]);
    counts.set(kind, (counts.get(kind) ?? 0) + 1);
  }
  const toggle = (kind: PinKind) => {
    const next = new Set(chosen);
    if (!next.delete(kind)) next.add(kind);
    onChange(next);
  };
  const list = (
    <ul>
      {PIN_KEYS.map((kind) => (
        <li key={kind}>
          <button
            type="button"
            aria-pressed={chosen.has(kind)}
            onClick={() => toggle(kind)}
            className={`flex h-9 w-full items-center gap-2 rounded px-2 text-left ${
              chosen.has(kind)
                ? "bg-accent-soft font-semibold"
                : "hover:bg-subtle"
            }`}
          >
            <PinIcon kind={kind} color={PINS[kind].color} />
            <span className="flex-1">{PINS[kind].label}</span>
            <span className="tabular-nums text-muted">
              {(counts.get(kind) ?? 0).toLocaleString("en-CA")}
            </span>
          </button>
        </li>
      ))}
      <li className="flex h-9 items-center gap-2 px-2">
        <span
          aria-hidden
          className="size-5 rounded-full border-[3px] border-negative"
        />
        Follow-up due
      </li>
    </ul>
  );
  const box =
    "absolute left-3 top-3 z-10 rounded-md border border-line bg-surface";
  return (
    <>
      <section
        aria-label="Colours"
        className={`${box} hidden w-52 p-1.5 lg:block`}
      >
        {list}
      </section>
      <details className={`${box} lg:hidden`}>
        <summary className="flex h-10 cursor-pointer list-none items-center px-3 font-medium [&::-webkit-details-marker]:hidden">
          Colours{chosen.size > 0 && ` (${chosen.size})`}
        </summary>
        <div className="w-52 border-t border-line p-1.5">{list}</div>
      </details>
    </>
  );
}
