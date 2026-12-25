import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { NewsPanel } from "@/components/news/news-panel";
import { PursuedList } from "@/components/prospects/pursued-list";
import { BackendNotice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Panel } from "@/components/ui/panel";
import { StatStrip } from "@/components/ui/stat-strip";
import { IdealSizeForm } from "@/components/verticals/ideal-size-form";
import { dataSource } from "@/lib/data";
import { formatNumber } from "@/lib/format";
import type { Vertical } from "@/types/verticals";

export const metadata: Metadata = { title: "Vertical dashboard" };

function stats(vertical: Vertical) {
  const rows: [label: string, value: number, detail: string][] = [
    [
      "Potential prospects",
      vertical.potentialCount,
      `Of ${formatNumber(vertical.leadCount)} companies identified`,
    ],
    ["New this week", vertical.newThisWeek, "Added to the directory"],
    ["Acquisition news", vertical.acquisitionCount, "Among your prospects"],
    [
      "Ownership changes",
      vertical.ownershipCount,
      "Including possible succession",
    ],
    ["Prospects", vertical.prospectCount, "Chosen from the leads"],
    ["Researched", vertical.researchedCount, "At least once"],
    ["Conversations", vertical.conversationCount, "Prospects who talked"],
    ["Opportunities", vertical.opportunityCount, "Came out of them"],
  ];
  return rows.map(([label, value, detail]) => ({
    label,
    value: formatNumber(value),
    detail,
  }));
}

export default async function VerticalPage({
  params,
}: PageProps<"/verticals/[slug]">) {
  const { slug } = await params;
  const [verticals, companies, news] = await Promise.all([
    dataSource.listVerticals(),
    dataSource.listPursued(),
    dataSource.getVerticalNews(slug),
  ]);
  if (!verticals || !companies) return <BackendNotice />;
  const vertical = verticals.find((v) => v.slug === slug);
  if (!vertical) notFound();
  const pursued = companies.filter((c) => c.verticalSlug === slug);

  return (
    <>
      <Link
        href="/"
        className="inline-flex min-h-8 items-center text-muted underline-offset-4 hover:text-ink hover:underline"
      >
        My Verticals
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-x-6">
        <PageHeader
          title={vertical.name}
          description={
            <>
              {vertical.territory}
              <br />
              {vertical.goal}
            </>
          }
        />
        <Link
          href={`/leads?vertical=${slug}`}
          className="mb-5 inline-flex h-10 items-center rounded-md bg-accent px-4 font-medium text-white hover:bg-accent-strong"
        >
          Find leads
        </Link>
      </div>
      <StatStrip
        className="mb-5 grid-cols-2 lg:grid-cols-4"
        stats={stats(vertical)}
      />
      <Panel title="Ideal prospect" className="mb-5">
        <IdealSizeForm vertical={vertical} />
      </Panel>
      <NewsPanel news={news} showCompanies className="mb-5" />
      <div className="grid items-start gap-5 xl:grid-cols-2">
        <Panel title="Reason to call now">
          <PursuedList
            companies={pursued.filter((c) => c.trigger)}
            empty="None yet. Research your prospects to look for recent developments."
          />
        </Panel>
        <Panel title="Good fit, no trigger yet">
          <PursuedList
            companies={pursued.filter((c) => !c.trigger)}
            empty="Nothing here. Choose businesses to pursue in Lead Finder."
          />
        </Panel>
      </div>
    </>
  );
}
