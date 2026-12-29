import Link from "next/link";
import { Panel } from "@/components/ui";
import type { Company, Pipeline } from "@/data/model";
import { isDue, PINS, pinOf } from "./plan";
import { PinIcon } from "./pin-icon";

/** Everybody we said we would come back to by today, longest waiting first. */
export function DueList({
  companies,
  pipelines,
  today,
}: {
  companies: Company[];
  pipelines: Record<string, Pipeline>;
  today: string;
}) {
  const due = companies
    .filter(({ id }) => isDue(pipelines[id], today))
    .toSorted((a, b) =>
      pipelines[a.id].followUp! < pipelines[b.id].followUp! ? -1 : 1,
    );
  if (!due.length) return <p className="text-muted">Nobody today.</p>;
  return (
    <Panel>
      <ul className="divide-y divide-line">
        {due.map((company) => {
          const pipeline = pipelines[company.id];
          const pin = PINS[pinOf(pipeline)];
          return (
            <li
              key={company.id}
              className="flex items-center gap-3 px-4 py-2.5"
            >
              <PinIcon kind={pinOf(pipeline)} color={pin.color} />
              <span className="min-w-0 flex-1">
                <Link
                  href={`/companies/${company.id}`}
                  className="font-medium hover:underline"
                >
                  {company.name}
                </Link>
                <span className="block text-muted">
                  {[
                    pin.label,
                    pipeline.tries > 0 &&
                      `${pipeline.tries} ${pipeline.tries === 1 ? "try" : "tries"}`,
                    company.city,
                    company.country,
                  ]
                    .filter(Boolean)
                    .join(", ")}
                </span>
              </span>
              <span className="shrink-0 tabular-nums text-notice">
                {pipeline.followUp === today
                  ? "Today"
                  : `Since ${pipeline.followUp}`}
              </span>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}
