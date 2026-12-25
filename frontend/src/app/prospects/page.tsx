import type { Metadata } from "next";
import { ProspectExplorer } from "@/components/prospects/prospect-explorer";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { dataSource } from "@/lib/data";

export const metadata: Metadata = { title: "Prospects" };

export default async function ProspectsPage() {
  const list = await dataSource.listProspects();

  return (
    <>
      <PageHeader
        title="Prospects"
        description="Every company being researched, qualified or contacted"
      />
      {list.incomplete && (
        <Notice>
          Companies you added are not shown, because the backend is not
          responding.
        </Notice>
      )}
      <ProspectExplorer prospects={list.prospects} />
    </>
  );
}
