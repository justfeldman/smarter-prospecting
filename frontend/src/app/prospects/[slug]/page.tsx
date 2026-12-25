import { notFound } from "next/navigation";
import { NewsPanel } from "@/components/news/news-panel";
import { OwnershipPanel } from "@/components/ownership/ownership-panel";
import { SignalList } from "@/components/prospects/signal-list";
import { Panel } from "@/components/ui/panel";
import { CompanyCard } from "@/components/workspace/company-card";
import { CompanyMetrics } from "@/components/workspace/company-metrics";
import { dataSource } from "@/lib/data";

export default async function OverviewPage({
  params,
}: PageProps<"/prospects/[slug]">) {
  const { slug } = await params;
  const prospect = await dataSource.getProspect(slug);
  if (!prospect) notFound();
  const { isSample } = prospect.company;

  return (
    <div className="grid items-start gap-5 xl:grid-cols-[360px_minmax(0,1fr)]">
      <CompanyCard prospect={prospect} />
      <div className="grid min-w-0 gap-5">
        {prospect.ownership && (
          <OwnershipPanel slug={slug} ownership={prospect.ownership} />
        )}
        <CompanyMetrics company={prospect.company} />
        {isSample ? (
          <Panel title="Signals">
            <SignalList signals={await dataSource.listSignals(slug)} />
          </Panel>
        ) : (
          <NewsPanel news={await dataSource.getProspectNews(slug)} />
        )}
      </div>
    </div>
  );
}
