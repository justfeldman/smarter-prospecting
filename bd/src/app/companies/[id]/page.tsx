import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CompanyActions } from "@/components/company-actions";
import { CompanyDetails } from "@/components/company-details";
import { Page, Panel } from "@/components/ui";
import { DAILY_TARGET, store } from "@/lib/store";
import { today } from "@/lib/today";

type Props = PageProps<"/companies/[id]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: store().company((await params).id)?.name };
}

export default async function CompanyPage({ params }: Props) {
  const { id } = await params;
  const company = store().company(id);
  if (!company) notFound();
  return (
    <Page title={company.name}>
      <div className="grid items-start gap-5 lg:grid-cols-[1fr_20rem]">
        <Panel>
          <div className="p-5">
            <CompanyDetails company={company} />
          </div>
        </Panel>
        <Panel>
          <div className="p-5">
            <CompanyActions
              companyId={id}
              lists={store().lists()}
              memberOf={store().memberships()[id] ?? []}
              todayName={today()}
              target={DAILY_TARGET}
            />
          </div>
        </Panel>
      </div>
    </Page>
  );
}
