import type { Metadata } from "next";
import { MyProspects } from "@/components/prospects/my-prospects";
import { ProspectTable } from "@/components/prospects/prospect-table";
import { BackendNotice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Panel } from "@/components/ui/panel";
import { dataSource } from "@/lib/data";

export const metadata: Metadata = { title: "My Prospects" };

export default async function ProspectsPage() {
  const [companies, verticals] = await Promise.all([
    dataSource.listPursued(),
    dataSource.listVerticals(),
  ]);

  return (
    <>
      <PageHeader
        title="My Prospects"
        description="Companies you have chosen to pursue"
      />
      {companies && verticals ? (
        <MyProspects companies={companies} verticals={verticals} />
      ) : (
        <BackendNotice />
      )}
      <Panel
        className="mt-10"
        title="Sample companies"
        aside="Fictional, for trying out the workspace"
      >
        <ProspectTable prospects={dataSource.listSamples()} detailed />
      </Panel>
    </>
  );
}
