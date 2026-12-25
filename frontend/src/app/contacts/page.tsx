import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { PlannedModule } from "@/components/ui/planned-module";

export const metadata: Metadata = { title: "Contacts" };

export default function ContactsPage() {
  return (
    <>
      <PageHeader
        title="Contacts"
        description="Decision makers across all prospects"
      />
      <PlannedModule
        milestone={4}
        summary="Find any contact without opening each company."
        contents={[
          "Searchable directory of decision makers",
          "Role in the banking decision and last contact date",
          "Source and date for every contact detail",
        ]}
      />
    </>
  );
}
