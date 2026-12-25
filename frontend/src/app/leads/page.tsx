import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { LeadFinder } from "@/components/leads/lead-finder";
import { BackendNotice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { dataSource } from "@/lib/data";
import { formatDate } from "@/lib/format";

export const metadata: Metadata = { title: "Lead Finder" };

const TERMS =
  "https://www.arcgis.com/sharing/rest/content/items/961c790805c14d8da258ec91bf4117e3/data";

export default async function LeadsPage({ searchParams }: PageProps<"/leads">) {
  const { vertical: requested } = await searchParams;
  const verticals = await dataSource.listVerticals();
  const selected = requested
    ? verticals?.find((v) => v.slug === requested)
    : verticals?.[0];
  if (verticals && !selected) notFound();
  const leads = selected && (await dataSource.listLeads(selected.slug));

  return (
    <>
      <PageHeader
        title="Lead Finder"
        description="Businesses in each of your verticals, from public sources"
      />
      {verticals && selected && leads ? (
        <>
          <nav aria-label="Verticals" className="mb-5 flex flex-wrap gap-2">
            {verticals.map((v) => (
              <Link
                key={v.slug}
                href={`/leads?vertical=${v.slug}`}
                aria-current={v.slug === selected.slug ? "page" : undefined}
                className="inline-flex min-h-10 items-center gap-2 rounded-md border border-line bg-surface px-3 font-medium hover:bg-page aria-[current]:border-accent aria-[current]:bg-accent-soft aria-[current]:text-accent-strong"
              >
                {v.name}
                <span className="text-xs tabular-nums">{v.potentialCount}</span>
              </Link>
            ))}
          </nav>
          {selected.directoryUpdatedAt ? (
            <LeadFinder
              key={selected.slug}
              vertical={selected.slug}
              leads={leads}
            />
          ) : (
            <p className="rounded-lg border border-line bg-surface px-4 py-6">
              The business directory has not been loaded yet. The research
              worker loads it when it starts, which takes about a minute.
            </p>
          )}
          <p className="mt-4 max-w-prose text-xs text-muted">
            Source: City of Mississauga Business Directory 2025, under the
            city&rsquo;s{" "}
            <a
              href={TERMS}
              target="_blank"
              rel="noopener noreferrer"
              className="underline underline-offset-2"
            >
              terms of use
            </a>
            .{" "}
            {selected.directoryUpdatedAt &&
              `Read ${formatDate(selected.directoryUpdatedAt, "long")}. `}
            Businesses choose to be listed, so some are missing, and it covers
            Mississauga only. The rest of the Greater Toronto Area has no source
            yet.
          </p>
        </>
      ) : (
        <BackendNotice />
      )}
    </>
  );
}
