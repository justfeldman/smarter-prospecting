import type { Metadata } from "next";
import { ProspectExplorer } from "@/components/prospects/prospect-explorer";
import { PageHeader } from "@/components/ui/page-header";
import { dataSource } from "@/lib/data";

export const metadata: Metadata = { title: "Prospects" };

export default async function ProspectsPage() {
  return (
    <>
      <PageHeader
        title="Prospects"
        description="Every company being researched, qualified or contacted"
      />
      <ProspectExplorer prospects={await dataSource.listProspects()} />
    </>
  );
}
