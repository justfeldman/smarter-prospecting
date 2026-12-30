import Link from "next/link";
import { NextStep, Panel } from "@/components/ui";
import type { Company, Pipeline } from "@/data/model";
import { isDue, PINS, pinOf } from "./plan";
import { PinIcon } from "./pin-icon";

/** Everybody we said we would come back to by today, longest waiting first. */
export function DueList({
  companies,
  pipelines,
  today,
  limit = Infinity,
}: {
  companies: Company[];
  pipelines: Record<string, Pipeline>;
  today: string;
  /** Show only the first of them, with a link to the rest. */
  limit?: number;
}) {
  const due = companies
    .filter(({ id }) => isDue(pipelines[id], today))
    .toSorted((a, b) =>
      pipelines[a.id].followUp! < pipelines[b.id].followUp! ? -1 : 1,
    );
  if (!due.length)
    return (
      <NextStep href="/go" action="Open To do">
        Nobody to go back to today. Start with somebody new.
      </NextStep>
    );
  return (
    <Panel>
      <ul className="divide-y divide-line">
        {due.slice(0, limit).map((company) => {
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
        {due.length > limit && (
          <li>
            <Link
              href="/outbound"
              className="block px-4 py-2.5 text-muted hover:underline"
            >
              {due.length - limit} more
            </Link>
          </li>
        )}
      </ul>
    </Panel>
  );
}
