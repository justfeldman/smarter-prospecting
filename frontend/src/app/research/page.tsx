import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { PlannedModule } from "@/components/ui/planned-module";

export const metadata: Metadata = { title: "Research" };

export default function ResearchPage() {
  return (
    <>
      <PageHeader
        title="Research"
        description="Research activity across all prospects"
      />
      <PlannedModule
        milestone={2}
        summary="Start research and follow every run from one place."
        contents={[
          "Queue of running, finished and failed research",
          "Newest findings across the pipeline",
          "Companies whose research is out of date",
        ]}
      />
    </>
  );
}
