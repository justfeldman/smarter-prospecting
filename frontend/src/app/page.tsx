import type { Metadata } from "next";
import { PursuedList } from "@/components/prospects/pursued-list";
import { BackendNotice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Panel } from "@/components/ui/panel";
import { VerticalCard } from "@/components/verticals/vertical-card";
import { VerticalResults } from "@/components/verticals/vertical-results";
import { dataSource } from "@/lib/data";

export const metadata: Metadata = { title: "My Verticals" };

export default async function VerticalsPage() {
  const [verticals, companies] = await Promise.all([
    dataSource.listVerticals(),
    dataSource.listPursued(),
  ]);

  return (
    <>
      <PageHeader
        title="My Verticals"
        description={
          verticals
            ? `${verticals.length} assigned`
            : "Your assigned territories"
        }
      />
      {verticals && companies ? (
        <div className="grid gap-5">
          <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
            {verticals.map((vertical) => (
              <VerticalCard key={vertical.slug} vertical={vertical} />
            ))}
          </div>
          <div className="grid items-start gap-5 xl:grid-cols-2">
            <Panel title="Reasons to call now">
              <PursuedList
                companies={companies.filter((c) => c.trigger).slice(0, 6)}
                empty="None yet. Research your prospects to look for recent developments."
              />
            </Panel>
            <Panel
              title="Results by vertical"
              aside="Which vertical leads to conversations"
            >
              <VerticalResults verticals={verticals} />
            </Panel>
          </div>
        </div>
      ) : (
        <BackendNotice />
      )}
    </>
  );
}
