import type { Metadata } from "next";
import { ResearchActivity } from "@/components/research/research-activity";
import { dataSource } from "@/lib/data";
import { PageHeader } from "@/components/ui/page-header";

export const metadata: Metadata = { title: "Research" };

export default async function ResearchPage() {
  const verticals = await dataSource.listVerticals();

  return (
    <>
      <PageHeader
        title="Research"
        description="Research activity across all prospects"
      />
      <ResearchActivity verticals={verticals ?? []} />
    </>
  );
}
