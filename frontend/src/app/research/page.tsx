import type { Metadata } from "next";
import { ResearchActivity } from "@/components/research/research-activity";
import { PageHeader } from "@/components/ui/page-header";

export const metadata: Metadata = { title: "Research" };

export default function ResearchPage() {
  return (
    <>
      <PageHeader
        title="Research"
        description="Research activity across all prospects"
      />
      <ResearchActivity />
    </>
  );
}
