import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { FIND, PERFORMANCE, REACH, SectionTabs } from "./section-tabs";

const SECTIONS = {
  find: ["Find", FIND],
  reach: ["Reach out", REACH],
  performance: ["Performance", PERFORMANCE],
} as const;
export function Tabs({ of }: { of: keyof typeof SECTIONS }) {
  const [label, tabs] = SECTIONS[of];
  return <SectionTabs label={label} tabs={tabs} />;
}

/* 16px text on phones stops iOS zooming in when a field is focused. */
export const control =
  "h-10 rounded-md border border-line bg-surface px-3 text-base text-ink sm:text-sm";

export const quietButton =
  "inline-flex h-10 items-center justify-center gap-2 whitespace-nowrap rounded-md border border-line bg-surface px-3 font-medium hover:bg-subtle disabled:text-muted";

export function Button({ className = "", ...props }: ComponentProps<"button">) {
  return (
    <button
      type="button"
      className={`inline-flex h-10 items-center justify-center whitespace-nowrap rounded-md bg-accent px-4 font-medium text-white hover:bg-accent-strong disabled:cursor-default disabled:bg-subtle disabled:text-muted ${className}`}
      {...props}
    />
  );
}

export function Page({
  title,
  intro,
  action,
  section,
  children,
}: {
  title: string;
  intro?: ReactNode;
  action?: ReactNode;
  /** Shows the other views of the section above the title. */
  section?: keyof typeof SECTIONS;
  children?: ReactNode;
}) {
  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6 lg:px-8">
      {section && <Tabs of={section} />}
      {/* The corner belongs to the bell. */}
      <header className="mb-5 flex flex-wrap items-end justify-between gap-3 pr-10 xl:pr-0">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          {intro && <p className="mt-1 max-w-prose text-muted">{intro}</p>}
        </div>
        {action}
      </header>
      {children}
    </div>
  );
}

export function Panel({ children }: { children: ReactNode }) {
  return (
    <section className="rounded-lg border border-line bg-surface">
      {children}
    </section>
  );
}

/** Instead of an empty section: why it is empty, and the one thing to do about it. */
export function NextStep({
  href,
  action,
  children,
}: {
  href: string;
  action: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-surface px-4 py-3">
      <p className="max-w-prose text-muted">{children}</p>
      <Link href={href} className={quietButton}>
        {action}
      </Link>
    </div>
  );
}

export const textLink =
  "break-words text-accent-strong underline underline-offset-4";

/** A link to the page a fact came from, shown as its address. */
export function Source({ url }: { url: string }) {
  const { hostname, pathname } = new URL(url);
  const path = pathname.replace(/\/$/, "");
  return (
    <a
      className="break-all text-muted underline underline-offset-4 hover:text-ink"
      href={url}
      target="_blank"
      rel="noreferrer"
    >
      {hostname.replace(/^www\./, "")}
      {path.length > 40 ? `${path.slice(0, 40)}…` : path}
    </a>
  );
}
