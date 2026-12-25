export interface ColumnDatum {
  label: string;
  value: number;
  display: string;
}

const PLOT_HEIGHT = 132;

/**
 * Single-series columns. The latest value is labelled; the rest show on hover or
 * focus. Always place it next to a table holding the same figures.
 */
export function ColumnChart({
  title,
  data,
}: {
  title: string;
  data: ColumnDatum[];
}) {
  const max = Math.max(0, ...data.map((d) => d.value));
  const min = Math.min(0, ...data.map((d) => d.value));
  const scale = PLOT_HEIGHT / (max - min || 1);
  const baseline = -min * scale;

  return (
    <figure className="min-w-0">
      <figcaption className="font-medium">{title}</figcaption>
      <ol className="mt-3 flex gap-2">
        {data.map((d, i) => {
          const height = Math.max(Math.abs(d.value) * scale, 1);
          const negative = d.value < 0;
          const latest = i === data.length - 1;
          return (
            <li
              key={d.label}
              tabIndex={0}
              aria-label={`${d.label}: ${d.display}`}
              className="group flex-1 rounded-sm text-center text-xs tabular-nums"
            >
              <div className="relative mt-5" style={{ height: PLOT_HEIGHT }}>
                <div
                  className="absolute -inset-x-1 border-t border-line"
                  style={{ bottom: baseline }}
                />
                <div
                  className={`absolute left-1/2 w-6 -translate-x-1/2 bg-accent group-hover:bg-accent-strong group-focus:bg-accent-strong ${
                    negative ? "rounded-b" : "rounded-t"
                  }`}
                  style={{
                    height,
                    bottom: negative ? baseline - height : baseline,
                  }}
                />
                <span
                  className={`absolute left-1/2 -translate-x-1/2 whitespace-nowrap font-semibold ${
                    latest
                      ? ""
                      : "opacity-0 group-hover:opacity-100 group-focus:opacity-100"
                  }`}
                  style={{ bottom: baseline + (negative ? 0 : height) + 3 }}
                >
                  {d.display}
                </span>
              </div>
              <span className="mt-1.5 block text-muted">{d.label}</span>
            </li>
          );
        })}
      </ol>
    </figure>
  );
}
