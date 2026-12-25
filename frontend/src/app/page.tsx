import Link from "next/link";
import { PipelineByStage } from "@/components/dashboard/pipeline-by-stage";
import { ProspectTable } from "@/components/prospects/prospect-table";
import { SignalList } from "@/components/prospects/signal-list";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Panel } from "@/components/ui/panel";
import { StatStrip } from "@/components/ui/stat-strip";
import { dataSource } from "@/lib/data";
import { HIGH_FIT_SCORE } from "@/lib/fit";
import { formatDate } from "@/lib/format";

export default async function DashboardPage() {
  const summary = await dataSource.getDashboardSummary();

  return (
    <>
      <PageHeader
        title="Dashboard"
        description={`Pipeline and market activity as of ${formatDate(summary.asOf, "long")}`}
      />
      {summary.incomplete && (
        <Notice>
          Companies you added are not shown, because the backend is not
          responding.
        </Notice>
      )}
      <StatStrip
        className="mb-5 grid-cols-2 xl:grid-cols-4"
        stats={[
          {
            label: "Prospects",
            value: String(summary.prospectCount),
            detail: "In the pipeline",
          },
          {
            label: "High fit",
            value: String(summary.highFitCount),
            detail: `Scoring ${HIGH_FIT_SCORE} or above`,
          },
          {
            label: "Qualified or later",
            value: String(summary.qualifiedOrLaterCount),
            detail: `Of ${summary.prospectCount} prospects`,
          },
          {
            label: "New signals",
            value: String(summary.signalsLast7Days),
            detail: "In the last 7 days",
          },
        ]}
      />
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Panel
          title="Best prospects to work next"
          aside={
            <Link
              href="/prospects"
              className="font-medium text-accent-strong underline-offset-4 hover:underline"
            >
              All prospects
            </Link>
          }
        >
          <ProspectTable prospects={summary.priorityProspects} />
        </Panel>
        <div className="grid gap-5 md:grid-cols-2 md:items-start xl:grid-cols-1">
          <Panel title="Pipeline by stage" aside="Number of prospects">
            <PipelineByStage counts={summary.stageCounts} />
          </Panel>
          <Panel title="Latest signals">
            <SignalList signals={summary.recentSignals} showCompany />
          </Panel>
        </div>
      </div>
    </>
  );
}
