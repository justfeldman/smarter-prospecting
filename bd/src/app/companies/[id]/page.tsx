import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Page, Panel } from "@/components/ui";
import { store } from "@/data/store";
import { today } from "@/data/today";
import { CompanyProfile } from "@/features/companies/company-profile";

type Props = PageProps<"/companies/[id]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const company = await (await store()).company((await params).id);
  return { title: company?.name };
}

export default async function CompanyPage({ params }: Props) {
  const { id } = await params;
  const record = await (await store()).record(id);
  if (!record) notFound();
  return (
    <Page title={record.company.name}>
      <Panel>
        <div className="p-4 sm:p-6">
          <CompanyProfile
            key={id}
            id={id}
            initial={record}
            todayName={today()}
          />
        </div>
      </Panel>
    </Page>
  );
}
