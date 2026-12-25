import { notFound } from "next/navigation";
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
  const [prospect, signals] = await Promise.all([
    dataSource.getProspect(slug),
    dataSource.listSignals(slug),
  ]);
  if (!prospect) notFound();

  return (
    <div className="grid items-start gap-5 xl:grid-cols-[360px_minmax(0,1fr)]">
      <CompanyCard prospect={prospect} />
      <div className="grid min-w-0 gap-5">
        {prospect.ownership && (
          <OwnershipPanel slug={slug} ownership={prospect.ownership} />
        )}
        <CompanyMetrics company={prospect.company} />
        <Panel title="Signals">
          <SignalList signals={signals} />
        </Panel>
      </div>
    </div>
  );
}
