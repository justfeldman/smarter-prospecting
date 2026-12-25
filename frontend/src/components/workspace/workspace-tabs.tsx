"use client";

import Link from "next/link";
import { useSelectedLayoutSegment } from "next/navigation";
import { PLANNED_SECTIONS } from "./sections";

const TABS = [
  { segment: null, label: "Overview" },
  { segment: "research", label: "Live Research" },
  ...Object.entries(PLANNED_SECTIONS).map(([segment, { title }]) => ({
    segment,
    label: title,
  })),
];

export function WorkspaceTabs({ slug }: { slug: string }) {
  const selected = useSelectedLayoutSegment();

  return (
    <nav
      aria-label="Company workspace"
      className="-mx-4 mb-5 overflow-x-auto border-b border-line px-4 sm:mx-0 sm:px-0"
    >
      <ul className="flex gap-6">
        {TABS.map(({ segment, label }) => {
          const active = selected === segment;
          return (
            <li key={label}>
              <Link
                href={`/prospects/${slug}${segment ? `/${segment}` : ""}`}
                aria-current={active ? "page" : undefined}
                className={`flex h-11 items-center whitespace-nowrap border-b-2 font-medium -outline-offset-2 ${
                  active
                    ? "border-accent text-accent-strong"
                    : "border-transparent text-muted hover:text-ink"
                }`}
              >
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
