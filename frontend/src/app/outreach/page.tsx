import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { PlannedModule } from "@/components/ui/planned-module";

export const metadata: Metadata = { title: "Outreach" };

export default function OutreachPage() {
  return (
    <>
      <PageHeader title="Outreach" description="Email drafts and follow-ups" />
      <PlannedModule
        milestone={4}
        summary="Manage drafts and follow-ups for every prospect."
        contents={[
          "Drafts waiting for review",
          "Follow-ups due this week",
          "Outreach history by company",
        ]}
      />
    </>
  );
}
