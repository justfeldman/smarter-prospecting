import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { PlannedModule } from "@/components/ui/planned-module";

export const metadata: Metadata = { title: "Outreach" };

export default function OutreachPage() {
  return (
    <>
      <PageHeader
        title="Outreach"
        description="Contacts, calls and follow-ups"
      />
      <PlannedModule
        milestone={5}
        summary="Know who to speak to, what was said and what happens next."
        contents={[
          "Decision makers, with a source and date for every contact detail",
          "Calls and conversations by company",
          "Email drafts waiting for review",
          "Follow-ups due this week",
        ]}
      />
    </>
  );
}
