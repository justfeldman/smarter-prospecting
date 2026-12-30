"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** The views of one section, above its pages. */
export const FIND = [
  ["/", "Best"],
  ["/map", "Map"],
  ["/near", "Near me"],
  ["/companies", "Lists"],
  ["/contacts", "People"],
] as const;
export const REACH = [
  ["/go", "Next"],
  ["/check-in", "Feedback"],
  ["/linkedin", "Approve"],
  ["/instagram", "Instagram"],
] as const;
export const PERFORMANCE = [
  ["/performance", "Results"],
  ["/news", "Report"],
  ["/dashboard", "Our list"],
] as const;

export function SectionTabs({
  label,
  tabs,
  isFlush,
}: {
  label: string;
  tabs: readonly (readonly [href: string, label: string])[];
  /** On a page that uses the whole width. */
  isFlush?: boolean;
}) {
  const pathname = usePathname();
  return (
    <nav
      aria-label={label}
      className={`flex gap-1 overflow-x-auto border-b border-line pr-14 print:hidden max-lg:gap-0 ${isFlush ? "bg-surface pl-2" : "mb-5"}`}
    >
      {tabs.map(([href, name]) => {
        const isHere = pathname === href;
        return (
          <Link
            key={href}
            href={href}
            aria-current={isHere ? "page" : undefined}
            className={`-mb-px flex h-11 shrink-0 items-center border-b-2 px-3 font-medium max-lg:px-2.5 -outline-offset-2 ${
              isHere
                ? "border-accent text-accent-strong"
                : "border-transparent text-muted hover:text-ink"
            }`}
          >
            {name}
          </Link>
        );
      })}
    </nav>
  );
}
